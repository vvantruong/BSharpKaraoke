import fs from 'node:fs/promises'
import path from 'node:path'
import { and, eq, sql } from 'drizzle-orm'
import type { ProjectDoc } from '@bsharp/shared'
import { defaultEqualizer, defaultPalette, liftTitle } from '@bsharp/shared'
import { db } from '../db/client.js'
import { lyricDocs, projects } from '../db/schema.js'
import { env } from '../env.js'
import { HttpError } from './errors.js'
import { newId } from './ids.js'

export const projectDir = (userId: string, projectId: string) =>
  path.join(env.dataDir, 'users', userId, 'projects', projectId)

/** Inside a project's media subfolder: the app's own copies, apart from the files the owner puts there. */
export const STORE = 'Studio files'

/* An unplugged drive must stop the save, not fill the computer's own disk. */
export const mediaReady = () => fs.mkdir(env.mediaDir, { recursive: true }).then(() => undefined, () => {
  throw new HttpError(503, `The media folder ${env.mediaDir} cannot be reached. Connect its drive and try again.`)
})

export const storeDir = (folder: string) => path.join(env.mediaDir, folder, STORE)

/* What each linked folder in a project leads to. Everything else in the project keeps using plain relative paths. */
const links = (store: string) => ({ assets: store, exports: path.join(store, 'exports') })

const linkStore = async (dir: string, projectId: string) => {
  const { mediaFolder } = await loadProjectRow(projectId)
  if (!mediaFolder) return
  await mediaReady()
  await fs.mkdir(dir, { recursive: true })
  for (const [name, target] of Object.entries(links(storeDir(mediaFolder)))) {
    await fs.mkdir(target, { recursive: true })
    // A folder that is already there stays in use until the app next starts and moves it.
    await fs.symlink(target, path.join(dir, name)).catch((error: NodeJS.ErrnoException) => { if (error.code !== 'EEXIST') throw error })
  }
}

const listFiles = async (dir: string) => {
  const items = await fs.readdir(dir, { withFileTypes: true, recursive: true })
  return Promise.all(items.filter((item) => item.isFile()).map(async (item) => {
    const file = path.join(item.parentPath, item.name)
    return { rel: path.relative(dir, file), size: (await fs.stat(file)).size }
  }))
}

/* Move a project's files into its media subfolder. The old copy only goes once every file is confirmed in the new place. */
export const moveToStore = async (userId: string, projectId: string, folder: string) => {
  const dir = projectDir(userId, projectId)
  for (const [name, target] of Object.entries(links(storeDir(folder)))) {
    const place = path.join(dir, name)
    const now = await fs.lstat(place).catch(() => null)
    if (!now || (now.isSymbolicLink() && await fs.readlink(place) === target)) continue
    const files = await listFiles(place)
    await fs.cp(await fs.realpath(place), target, { recursive: true, preserveTimestamps: true })
    for (const file of files) {
      const { size } = await fs.stat(path.join(target, file.rel))
      if (size !== file.size) throw new Error(`${file.rel} was not copied in full`)
    }
    const old = `${place}.moved`
    await fs.rename(place, old)
    await fs.symlink(target, place)
    // For a link this removes the link alone, so files in an earlier media folder stay there.
    await fs.rm(old, { recursive: true, force: true })
  }
}

export const removeProjectFiles = async (userId: string, projectId: string, folder: string | null) => {
  await fs.rm(projectDir(userId, projectId), { recursive: true, force: true })
  if (env.assetsInMedia && folder) await fs.rm(storeDir(folder), { recursive: true, force: true })
}

export const ensureProjectDir = async (userId: string, projectId: string) => {
  const dir = projectDir(userId, projectId)
  if (env.assetsInMedia) await linkStore(dir, projectId)
  await fs.mkdir(path.join(dir, 'assets/audio'), { recursive: true })
  await fs.mkdir(path.join(dir, 'assets/stills'), { recursive: true })
  await fs.mkdir(path.join(dir, 'assets/clips'), { recursive: true })
  await fs.mkdir(path.join(dir, 'assets/stems'), { recursive: true })
  await fs.mkdir(path.join(dir, 'lyrics'), { recursive: true })
  await fs.mkdir(path.join(dir, 'exports'), { recursive: true })
  await fs.mkdir(path.join(dir, 'versions'), { recursive: true })
  return dir
}

export const blankDoc = (title: string, artist: string, language: string): ProjectDoc => ({
  title,
  artist,
  language,
  duration: 0,
  fps: 24,
  width: 1920,
  height: 1080,
  beat: 0.5,
  audio: '',
  originalAudio: '',
  flow: 'full-song',
  templateId: 'cinematic',
  lyricStyle: 'bounce-ball',
  lyricFont: 'sans',
  lyricScale: 1,
  lyricPosition: 'bottom',
  lyricDust: 'dust',
  leadIn: 'bar',
  equalizer: defaultEqualizer,
  filmSource: 'studio',
  instructions: '',
  produced: false,
  version: 0,
  brand: 'B# Production',
  palette: defaultPalette,
  shots: [],
  lyrics: [],
})

const loadProjectRow = async (projectId: string) => {
  const [row] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1)
  if (!row) throw new Error('Project missing')
  return row
}

const readDiskDoc = async (userId: string, projectId: string) => {
  const file = path.join(projectDir(userId, projectId), 'project.json')
  return JSON.parse(await fs.readFile(file, 'utf8')) as ProjectDoc
}

export const readProjectDoc = async (userId: string, projectId: string): Promise<ProjectDoc> => {
  const row = await loadProjectRow(projectId)
  if (row.doc) return liftTitle(row.doc as ProjectDoc)
  try {
    const doc = liftTitle(await readDiskDoc(userId, projectId))
    await writeProjectDoc(userId, projectId, doc)
    return doc
  } catch {
    const doc = blankDoc(row.title, row.artist, row.language)
    doc.templateId = (row.templateId as ProjectDoc['templateId']) || 'cinematic'
    doc.lyricStyle = (row.lyricStyle as ProjectDoc['lyricStyle']) || 'bounce-ball'
    doc.instructions = row.instructions
    doc.produced = row.produced
    doc.version = row.version
    await writeProjectDoc(userId, projectId, doc)
    return doc
  }
}

export class RevisionConflict extends Error {
  constructor() { super('This song changed since you last read it. Read it again, then redo your edit on the current version.') }
}

/* Pass the revision the edit was based on to refuse it when someone else saved in between. */
export const writeProjectDoc = async (userId: string, projectId: string, doc: ProjectDoc, expected?: number) => {
  await ensureProjectDir(userId, projectId)
  const saved = await db.update(projects).set({
    title: doc.title,
    artist: doc.artist,
    language: doc.language,
    templateId: doc.templateId || 'cinematic',
    lyricStyle: doc.lyricStyle || 'bounce-ball',
    instructions: doc.instructions || '',
    produced: Boolean(doc.produced),
    version: doc.version || 0,
    durationMs: Math.round((doc.duration || 0) * 1000),
    fps: doc.fps || 24,
    width: doc.width || 1920,
    height: doc.height || 1080,
    doc,
    revision: sql`${projects.revision} + 1`,
    updatedAt: new Date(),
  }).where(and(eq(projects.id, projectId), expected === undefined ? undefined : eq(projects.revision, expected))).returning({ id: projects.id })
  if (!saved.length && expected !== undefined) throw new RevisionConflict()
  const [lyrics] = await db.select().from(lyricDocs).where(eq(lyricDocs.projectId, projectId)).limit(1)
  if (lyrics) {
    await db.update(lyricDocs).set({
      language: doc.language,
      lines: doc.lyrics,
      updatedAt: new Date(),
    }).where(eq(lyricDocs.projectId, projectId))
    return
  }
  await db.insert(lyricDocs).values({
    id: newId(),
    projectId,
    language: doc.language,
    lines: doc.lyrics,
  })
}

/* Read, change and save in one step. Without an expected revision it retries on top of whoever saved first. */
export const editProjectDoc = async (userId: string, projectId: string, edit: (doc: ProjectDoc) => void | Promise<void>, expected?: number) => {
  for (let tries = 0; ; tries += 1) {
    const { revision } = await loadProjectRow(projectId)
    if (expected !== undefined && revision !== expected) throw new RevisionConflict()
    const doc = await readProjectDoc(userId, projectId)
    await edit(doc)
    try {
      await writeProjectDoc(userId, projectId, doc, revision)
      return doc
    } catch (error) {
      if (!(error instanceof RevisionConflict) || expected !== undefined || tries > 4) throw error
    }
  }
}

export const readRevision = async (projectId: string) => (await loadProjectRow(projectId)).revision

export const readFilmJs = async (userId: string, projectId: string) => {
  const row = await loadProjectRow(projectId)
  if (row.filmJs) return row.filmJs
  try {
    const filmJs = await fs.readFile(path.join(projectDir(userId, projectId), 'film.js'), 'utf8')
    if (filmJs.trim()) {
      await db.update(projects).set({ filmJs, updatedAt: new Date() }).where(eq(projects.id, projectId))
      return filmJs
    }
  } catch {
    // Fall through to an empty film script.
  }
  return ''
}

export const writeFilmJs = async (userId: string, projectId: string, filmJs: string) => {
  const dir = await ensureProjectDir(userId, projectId)
  await fs.writeFile(path.join(dir, 'film.js'), filmJs)
  await db.update(projects).set({ filmJs, updatedAt: new Date() }).where(eq(projects.id, projectId))
}
