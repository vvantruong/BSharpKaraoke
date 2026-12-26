import { constants } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { and, eq, isNotNull, ne } from 'drizzle-orm'
import { db } from '../db/client.js'
import { assets, projects } from '../db/schema.js'
import { env } from '../env.js'
import { HttpError } from './errors.js'
import { MAX_UPLOAD, TOO_LARGE, mimeOf, storeMedia } from './media.js'
import { mediaReady, moveToStore, STORE } from './project-fs.js'

/* One folder the owner fills in Finder, with a subfolder for each project. The app only reads those files.
   With ASSETS_IN_MEDIA it also keeps its own copies there, under "Studio files". */

type Project = typeof projects.$inferSelect
export type MediaRole = 'song' | 'vocal' | 'instrumental' | 'background' | 'logo'

export const roleTypes: Record<string, RegExp> = {
  song: /^audio\//,
  vocal: /^audio\//,
  instrumental: /^audio\//,
  background: /^(image|video)\//,
  logo: /^image\/(png|jpeg|webp)$/,
}

const MAX_DEPTH = 3
const MAX_FILES = 1000
const isText = (name: string) => /\.(txt|lrc|md)$/i.test(name)
// Finder and the database can spell the same accented letter differently.
const same = (a: string, b: string) => a.normalize('NFC').toLowerCase() === b.normalize('NFC').toLowerCase()

const folderName = (title: string) =>
  title.normalize('NFC').replace(/[/\\:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').replace(/^[.\s]+|[.\s]+$/g, '').slice(0, 80).trim() || 'Untitled'

const subfolders = async () => {
  await mediaReady()
  return (await fs.readdir(env.mediaDir, { withFileTypes: true })).filter((item) => item.isDirectory() && !item.name.startsWith('.')).map((item) => item.name)
}

/* Give a project its subfolder. A folder already waiting under that name is used, unless another project has it. */
export const claimMediaFolder = async (projectId: string, title: string, wanted?: string) => {
  const [existing, rows] = await Promise.all([
    subfolders(),
    db.select({ folder: projects.mediaFolder }).from(projects).where(and(isNotNull(projects.mediaFolder), ne(projects.id, projectId))),
  ])
  const taken = (name: string) => rows.some((row) => same(row.folder as string, name))
  let name = wanted ?? folderName(title)
  if (wanted !== undefined) {
    if (!existing.some((item) => same(item, wanted))) throw new HttpError(404, `There is no "${wanted}" folder in the media folder`)
    if (taken(wanted)) throw new HttpError(409, `The "${wanted}" folder already belongs to another song`)
  }
  for (let n = 2; taken(name); n += 1) name = `${folderName(title)} ${n}`
  name = existing.find((item) => same(item, name)) || name
  await fs.mkdir(path.join(env.mediaDir, name), { recursive: true })
  await db.update(projects).set({ mediaFolder: name }).where(eq(projects.id, projectId))
  return name
}

/* When the app starts, every project gets its subfolder, including ones made before this or whose folder was removed. */
export const claimMissingFolders = async () => {
  const rows = await db.select({ id: projects.id, ownerId: projects.ownerId, title: projects.title, folder: projects.mediaFolder }).from(projects).orderBy(projects.createdAt)
  await mediaReady()
  await copyGuide()
  for (const row of rows) {
    if (row.folder) await fs.mkdir(path.join(env.mediaDir, row.folder), { recursive: true })
    const folder = row.folder || await claimMediaFolder(row.id, row.title)
    if (env.assetsInMedia) await moveToStore(row.ownerId, row.id, folder).catch((error) => console.error(`Could not move the files of "${row.title}" to the media folder, so they stay where they are:`, error))
  }
}

/* Agents read the guide from the media folder, so one kept elsewhere gets the latest copy. */
const copyGuide = async () => {
  const guide = path.join(env.root, 'media/BOT-GUIDE.md')
  const copy = path.join(env.mediaDir, 'BOT-GUIDE.md')
  if (guide === copy) return
  const [latest, had] = await Promise.all([fs.stat(guide).catch(() => null), fs.stat(copy).catch(() => null)])
  if (latest && (!had || had.mtimeMs < latest.mtimeMs)) await fs.copyFile(guide, copy)
}

/* Everything in the folder, except what belongs to other people's projects. */
export const listMedia = async (ownerId: string) => {
  const [linked, added] = await Promise.all([
    db.select({ id: projects.id, ownerId: projects.ownerId, folder: projects.mediaFolder }).from(projects).where(isNotNull(projects.mediaFolder)),
    db.select({ projectId: assets.projectId, name: assets.originalName, bytes: assets.bytes }).from(assets).innerJoin(projects, eq(projects.id, assets.projectId)).where(eq(projects.ownerId, ownerId)),
  ])
  let count = 0
  const walk = async (folder: string, song: string | null, depth: number): Promise<{ path: string; type: string; bytes: number; added?: true }[]> => {
    const items = await fs.readdir(path.join(env.mediaDir, folder), { withFileTypes: true }).catch(() => [])
    const files = []
    for (const item of items.sort((a, b) => a.name.localeCompare(b.name))) {
      if (item.name.startsWith('.') || (depth === 1 && item.name === STORE)) continue
      const rel = path.join(folder, item.name)
      // Links are neither files nor folders here, so nothing outside is ever reached.
      if (item.isDirectory() && folder && depth < MAX_DEPTH) files.push(...await walk(rel, song, depth + 1))
      if (!item.isFile() || count >= MAX_FILES) continue
      const type = isText(item.name) ? 'text' : mimeOf(item.name).split('/')[0]
      if (!['text', 'audio', 'image', 'video'].includes(type)) continue
      count += 1
      const { size } = await fs.stat(path.join(env.mediaDir, rel))
      const used = added.some((asset) => asset.projectId === song && asset.bytes === size && same(asset.name, item.name))
      files.push({ path: rel, type, bytes: size, ...(used ? { added: true as const } : {}) })
    }
    return files
  }
  const folders = []
  for (const folder of await subfolders()) {
    const owner = linked.find((row) => same(row.folder as string, folder))
    if (owner && owner.ownerId !== ownerId) continue
    folders.push({ folder, song_id: owner?.id || null, files: await walk(folder, owner?.id || null, 1) })
  }
  return { location: env.mediaDir, folders, shared_files: await walk('', null, 1), ...(count >= MAX_FILES ? { note: `Only the first ${MAX_FILES} files are listed` } : {}) }
}

/* Open one file for reading, refusing anything that leads out of the media folder. */
const openMedia = async (ownerId: string, given: string) => {
  const missing = () => new HttpError(404, `"${given}" is not in the media folder`)
  const rel = path.normalize(given)
  if (!given || path.isAbsolute(rel) || given.includes('\0') || rel.split(path.sep).some((part) => part.startsWith('.'))) throw missing()
  const root = await fs.realpath(env.mediaDir).catch(() => { throw missing() })
  const file = path.join(root, rel)
  const real = await fs.realpath(file).catch(() => { throw missing() })
  if (!same(real, file)) throw missing()
  const top = rel.split(path.sep)[0]
  if (rel !== top) {
    const linked = await db.select({ ownerId: projects.ownerId, folder: projects.mediaFolder }).from(projects).where(isNotNull(projects.mediaFolder))
    if (linked.some((row) => row.ownerId !== ownerId && same(row.folder as string, top))) throw missing()
  }
  const handle = await fs.open(real, constants.O_RDONLY | constants.O_NOFOLLOW).catch(() => { throw missing() })
  const stat = await handle.stat()
  if (!stat.isFile()) {
    await handle.close()
    throw missing()
  }
  return { handle, size: stat.size, name: path.basename(rel) }
}

export const readMediaText = async (ownerId: string, given: string) => {
  if (!isText(given)) throw new HttpError(400, 'Only .txt, .lrc and .md files can be read as text')
  const { handle, size } = await openMedia(ownerId, given)
  try {
    if (size > 200_000) throw new HttpError(413, 'That text file is too long')
    return await handle.readFile('utf8')
  } finally {
    await handle.close()
  }
}

/* Copy one file from the media folder into the project and put it to use. The original stays where it is. */
export const addFromMedia = async (row: Project, given: string, role: string, versionId?: string) => {
  if (!roleTypes[role]) throw new HttpError(400, 'Unknown role')
  if (!roleTypes[role].test(mimeOf(given))) throw new HttpError(400, `${path.basename(given)} cannot be used as ${role}`)
  const { handle, size, name } = await openMedia(row.ownerId, given)
  try {
    if (size > MAX_UPLOAD) throw new HttpError(413, `${name} ${TOO_LARGE}`)
    return await storeMedia(row, { stream: handle.createReadStream({ autoClose: false }), isCut: () => false, filename: name, mimetype: '', role, versionId })
  } finally {
    await handle.close()
  }
}
