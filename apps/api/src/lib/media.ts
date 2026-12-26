import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import type { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { eq } from 'drizzle-orm'
import { db } from '../db/client.js'
import { assets, type projects } from '../db/schema.js'
import { compileProject } from './compile.js'
import { HttpError } from './errors.js'
import { newId } from './ids.js'
import { editProjectDoc, ensureProjectDir, readProjectDoc } from './project-fs.js'
import { checkVersionLength, loadSongVersion, useVersionAudio } from './song-versions.js'
import { buildShots, fitShots, probeDuration } from './timeline.js'

const MAX_UPLOAD_GB = 1
export const MAX_UPLOAD = MAX_UPLOAD_GB * 1024 ** 3
export const TOO_LARGE = `is larger than ${MAX_UPLOAD_GB} GB`

const byName: Record<string, string> = { '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.flac': 'audio/flac', '.ogg': 'audio/ogg', '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif' }

export const mimeOf = (filename: string, given = '') => (
  /^(audio|video|image)\//.test(given) ? given : byName[path.extname(filename).toLowerCase()] || given
)

type Incoming = { stream: Readable; isCut: () => boolean; filename: string; mimetype: string; role: string; versionId?: string }

/* Save one uploaded file and put it to use in the song. */
export const storeMedia = async (row: typeof projects.$inferSelect, { stream, isCut, filename, mimetype, role, versionId }: Incoming) => {
  const id = row.id
  if (versionId) await loadSongVersion(id, versionId)
  const mime = mimeOf(filename, mimetype)
  const stemRole = role === 'vocal' || role === 'instrumental' ? role : null
  if (versionId && !stemRole) throw new HttpError(400, 'A version only takes its own backing track and vocal')
  const kind = versionId ? 'version' : stemRole ? 'stem' : role === 'logo' ? 'logo' : mime.startsWith('audio/') ? 'audio' : mime.startsWith('video/') ? 'clip' : mime.startsWith('image/') ? 'still' : null
  if (!kind) throw new HttpError(400, 'Upload audio, image, or video')
  if (stemRole && !mime.startsWith('audio/')) throw new HttpError(400, 'Stems must be audio files')
  if (kind === 'logo' && !/^image\/(png|jpeg|webp)$/.test(mime)) throw new HttpError(400, 'Use a PNG, JPG or WebP image for the logo')
  const assetId = newId()
  const given = path.extname(filename)
  const ext = /^\.[a-z0-9]{1,5}$/i.test(given) ? given : kind === 'audio' || stemRole ? '.wav' : kind === 'clip' ? '.mp4' : '.jpg'
  const folder = stemRole ? 'stems' : kind === 'audio' ? 'audio' : kind === 'clip' ? 'clips' : 'stills'
  const relPath = `assets/${folder}/${assetId}${ext}`
  const dir = await ensureProjectDir(row.ownerId, id)
  const dest = path.join(dir, relPath)
  try {
    await pipeline(stream, fs.createWriteStream(dest))
  } catch (error) {
    await fsp.rm(dest, { force: true })
    throw error
  }
  if (isCut()) {
    await fsp.rm(dest, { force: true })
    throw new HttpError(413, `That file ${TOO_LARGE}`)
  }
  const picture = kind === 'still' || kind === 'logo'
  const length = picture ? 0 : await probeDuration(dest)
  if (!picture && !length) {
    await fsp.rm(dest, { force: true })
    throw new HttpError(400, `${filename} could not be read. Try exporting it again as ${kind === 'clip' ? 'MP4' : 'MP3 or WAV'}.`)
  }
  if (versionId) {
    try {
      checkVersionLength(await readProjectDoc(row.ownerId, id), length, filename)
    } catch (error) {
      await fsp.rm(dest, { force: true })
      throw error
    }
  }
  const stat = await fsp.stat(dest)
  await db.insert(assets).values({
    id: assetId,
    projectId: id,
    kind,
    relPath,
    mime,
    bytes: stat.size,
    durationMs: length ? Math.round(length * 1000) : null,
    originalName: filename || relPath,
  })
  if (versionId && stemRole) {
    await useVersionAudio(row, versionId, stemRole, assetId)
    return { id: assetId, kind, relPath }
  }
  const media = await db.select().from(assets).where(eq(assets.projectId, id))
  const plates = media.filter((item) => item.kind === 'still' || item.kind === 'clip').map((item) => ({ id: item.id }))
  if (stemRole === 'vocal') await fsp.rm(path.join(dir, 'lyrics/heard.json'), { force: true })
  await editProjectDoc(row.ownerId, id, (doc) => {
    const sets = (duration: number) => {
      doc.duration = duration
      doc.shots = doc.shots.some((shot) => shot.plate) ? fitShots(doc.shots, duration) : buildShots(duration, plates)
    }
    if (stemRole === 'vocal') {
      doc.vocalStem = relPath
      if (!doc.audio) sets(length)
    } else if (stemRole === 'instrumental') {
      doc.instrumentalStem = relPath
      doc.audio = relPath
      sets(length)
    } else if (kind === 'audio') {
      doc.originalAudio = relPath
      if (!doc.instrumentalStem) {
        doc.audio = relPath
        sets(length)
      }
    } else if (kind !== 'logo' && !doc.shots.some((shot) => shot.plate)) {
      doc.shots = buildShots(doc.duration, plates)
    }
  })
  await compileProject(row.ownerId, id)
  return { id: assetId, kind, relPath }
}
