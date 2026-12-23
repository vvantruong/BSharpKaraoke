import fs from 'node:fs/promises'
import path from 'node:path'
import { and, asc, eq, sql } from 'drizzle-orm'
import { MAX_LENGTH_GAP, withVersion, type ProjectDoc, type SongVersion } from '@bsharp/shared'
import { db } from '../db/client.js'
import { assets, projects, songVersions } from '../db/schema.js'
import { readPeaks, PEAK_RATE } from './audio-analysis.js'
import { HttpError } from './errors.js'
import { newId } from './ids.js'
import { projectDir, readProjectDoc } from './project-fs.js'

/* Other keys of the same song. A version keeps only its subtitle and audio. The rest is always read from the master. */

type Project = typeof projects.$inferSelect
type Asset = typeof assets.$inferSelect

export const MAX_VERSIONS = 24

/* Tells an open studio, and any agent, that the song changed. */
const touch = (projectId: string) =>
  db.update(projects).set({ revision: sql`${projects.revision} + 1`, updatedAt: new Date() }).where(eq(projects.id, projectId))

const masterAsset = (doc: ProjectDoc, media: Asset[]) => media.find((item) => item.relPath === doc.audio)?.id || ''

export const listSongVersions = async (projectId: string, doc: ProjectDoc, media: Asset[]): Promise<SongVersion[]> => {
  const rows = await db.select().from(songVersions).where(eq(songVersions.projectId, projectId)).orderBy(asc(songVersions.createdAt))
  const track = (id: string | null) => {
    const asset = media.find((item) => item.id === id)
    return asset ? { path: asset.relPath, name: asset.originalName, duration: (asset.durationMs || 0) / 1000 } : null
  }
  return rows.map((row) => {
    const audio = track(row.audioAsset)
    return {
      id: row.id,
      subtitle: row.subtitle,
      audio,
      vocal: track(row.vocalAsset),
      lateBy: row.lateBy,
      problem: !audio ? 'no-audio'
        : Math.abs(audio.duration - doc.duration) > MAX_LENGTH_GAP ? 'length'
          : row.madeFor !== masterAsset(doc, media) ? 'master-changed' : null,
    }
  })
}

export const loadSongVersion = async (projectId: string, versionId: string) => {
  const [row] = await db.select().from(songVersions).where(and(eq(songVersions.id, versionId), eq(songVersions.projectId, projectId))).limit(1)
  if (!row) throw new HttpError(404, 'Version not found')
  return row
}

const cleanSubtitle = (value: unknown) => {
  const subtitle = typeof value === 'string' ? value.trim() : ''
  if (!subtitle) throw new HttpError(400, 'Give the version a subtitle, such as "Female key (+3)"')
  if (subtitle.length > 80) throw new HttpError(400, 'Keep the subtitle under 80 characters')
  return subtitle
}

const refuseTwin = async (projectId: string, subtitle: string, except = '') => {
  const rows = await db.select({ id: songVersions.id, subtitle: songVersions.subtitle }).from(songVersions).where(eq(songVersions.projectId, projectId))
  if (rows.some((row) => row.id !== except && row.subtitle.toLowerCase() === subtitle.toLowerCase())) throw new HttpError(409, `This song already has a version called "${subtitle}"`)
  return rows.length
}

export const createSongVersion = async (projectId: string, value: unknown) => {
  const subtitle = cleanSubtitle(value)
  if (await refuseTwin(projectId, subtitle) >= MAX_VERSIONS) throw new HttpError(400, `A song can have up to ${MAX_VERSIONS} versions`)
  const id = newId()
  await db.insert(songVersions).values({ id, projectId, subtitle })
  await touch(projectId)
  return id
}

export const changeSongVersion = async (row: Project, versionId: string, body: { subtitle?: unknown; stillFits?: unknown }) => {
  await loadSongVersion(row.id, versionId)
  const patch: Partial<typeof songVersions.$inferInsert> = {}
  if (body.subtitle !== undefined) {
    patch.subtitle = cleanSubtitle(body.subtitle)
    await refuseTwin(row.id, patch.subtitle, versionId)
  }
  if (body.stillFits === true) {
    const media = await db.select().from(assets).where(eq(assets.projectId, row.id))
    patch.madeFor = masterAsset(await readProjectDoc(row.ownerId, row.id), media)
  }
  if (!Object.keys(patch).length) throw new HttpError(400, 'Nothing to change')
  await db.update(songVersions).set(patch).where(eq(songVersions.id, versionId))
  await touch(row.id)
}

const dropFile = async (row: Project, assetId: string | null) => {
  if (!assetId) return
  const [asset] = await db.delete(assets).where(and(eq(assets.id, assetId), eq(assets.projectId, row.id), eq(assets.kind, 'version'))).returning()
  if (!asset) return
  const file = path.join(projectDir(row.ownerId, row.id), asset.relPath)
  await Promise.all([file, `${file}.peaks.json`].map((item) => fs.rm(item, { force: true })))
}

export const versionFiles = (versionId: string) => ({
  page: `karaoke.${versionId}.html`, data: `project-data.${versionId}.js`, spectrum: `spectrum.${versionId}.js`,
})

export const deleteSongVersion = async (row: Project, versionId: string) => {
  const version = await loadSongVersion(row.id, versionId)
  await db.delete(songVersions).where(eq(songVersions.id, versionId))
  await dropFile(row, version.audioAsset)
  await dropFile(row, version.vocalAsset)
  await Promise.all(Object.values(versionFiles(versionId)).map((name) => fs.rm(path.join(projectDir(row.ownerId, row.id), name), { force: true })))
  await touch(row.id)
}

/* The words are timed to the master, so a version may change pitch but not length. */
export const checkVersionLength = (doc: ProjectDoc, length: number, filename: string) => {
  if (!doc.audio || !doc.duration) throw new HttpError(400, 'Add the master backing track first')
  const gap = length - doc.duration
  if (Math.abs(gap) <= MAX_LENGTH_GAP) return
  throw new HttpError(400, `${filename} is ${Math.abs(gap).toFixed(1)} seconds ${gap > 0 ? 'longer' : 'shorter'} than the master, so the lyrics would not line up. Change the pitch without changing the speed.`)
}

/* How much later than the master this file starts. Loudness keeps its shape when the pitch changes, so the two can be laid over each other. */
export const startGap = (master: number[], other: number[]) => {
  const reach = PEAK_RATE
  const size = Math.min(master.length, other.length, PEAK_RATE * 240)
  if (size < PEAK_RATE * 5) return 0
  const score = (lag: number) => {
    let [n, a, b, aa, bb, ab] = [0, 0, 0, 0, 0, 0]
    for (let i = Math.max(0, -lag); i < size - Math.max(0, lag); i += 1) {
      const [x, y] = [master[i], other[i + lag]]
      n += 1; a += x; b += y; aa += x * x; bb += y * y; ab += x * y
    }
    const spread = Math.sqrt((aa - (a * a) / n) * (bb - (b * b) / n))
    return spread ? (ab - (a * b) / n) / spread : 0
  }
  const level = score(0)
  let best = { lag: 0, score: level }
  for (let lag = -reach; lag <= reach; lag += 1) {
    const value = score(lag)
    if (value > best.score) best = { lag, score: value }
  }
  // Steady beats look alike one beat apart, so only a clearly better match counts.
  return Math.abs(best.lag) >= 4 && best.score > 0.5 && best.score - level > 0.1 ? best.lag / PEAK_RATE : 0
}

export const useVersionAudio = async (row: Project, versionId: string, slot: 'instrumental' | 'vocal', assetId: string) => {
  const version = await loadSongVersion(row.id, versionId)
  const doc = await readProjectDoc(row.ownerId, row.id)
  const media = await db.select().from(assets).where(eq(assets.projectId, row.id))
  const dir = projectDir(row.ownerId, row.id)
  if (slot === 'vocal') {
    await db.update(songVersions).set({ vocalAsset: assetId }).where(eq(songVersions.id, versionId))
    await dropFile(row, version.vocalAsset)
  } else {
    const added = media.find((item) => item.id === assetId) as Asset
    const lateBy = await Promise.all([readPeaks(path.join(dir, doc.audio)), readPeaks(path.join(dir, added.relPath))]).then(([a, b]) => startGap(a, b), () => 0)
    await db.update(songVersions).set({ audioAsset: assetId, madeFor: masterAsset(doc, media), lateBy }).where(eq(songVersions.id, versionId))
    await dropFile(row, version.audioAsset)
  }
  await touch(row.id)
}

/* The master with one version's subtitle and audio laid over it, ready to draw. */
export const readVersionDoc = async (row: Pick<Project, 'id' | 'ownerId'>, versionId: string) => {
  const doc = await readProjectDoc(row.ownerId, row.id)
  const media = await db.select().from(assets).where(eq(assets.projectId, row.id))
  const version = (await listSongVersions(row.id, doc, media)).find((item) => item.id === versionId)
  if (!version) throw new HttpError(404, 'Version not found')
  return { doc: withVersion(doc, version), version }
}

/* Why this version cannot be drawn yet, in words for the person asking. */
export const versionBlocker = (version: SongVersion) => (
  version.problem === 'no-audio' ? `Add a backing track to "${version.subtitle}" first`
    : version.problem === 'length' ? `The audio of "${version.subtitle}" is no longer the same length as the master. Add a new file for it.` : ''
)
