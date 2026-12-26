import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { and, asc, eq } from 'drizzle-orm'
import type { DocPatch, EditableKey, ProjectDoc, StyleTemplate, TemplateId } from '@bsharp/shared'
import { db } from '../db/client.js'
import { assets, projects, styleTemplates } from '../db/schema.js'
import { env } from '../env.js'
import { parsePatch } from './doc-patch.js'
import { HttpError } from './errors.js'
import { newId } from './ids.js'
import { storeMedia } from './media.js'
import { RevisionConflict, blankDoc, editProjectDoc, mediaReady, projectDir, readProjectDoc, readRevision } from './project-fs.js'

/* Named styles an account can put on any song. One of them may be the default, which new songs start with. */

type Project = typeof projects.$inferSelect
type Template = typeof styleTemplates.$inferSelect

/** What belongs to the style. Words, audio, pictures, title, subtitle and credits belong to each song. */
const styleKeys = ['templateId', 'lyricStyle', 'lyricFont', 'lyricScale', 'lyricPosition', 'lyricDust', 'leadIn', 'equalizer', 'brand', 'bar', 'watermark', 'backdrop', 'palette'] as const satisfies readonly EditableKey[]
const MOST = 50

// The dot keeps this out of the folders agents can list. It is named after the single default there used to be.
const logoDir = (userId: string) => (env.assetsInMedia ? path.join(env.mediaDir, '.song-defaults', userId) : path.join(env.dataDir, 'users', userId, 'defaults'))
const dropLogo = (userId: string, file?: string | null) => (file ? fsp.rm(path.join(logoDir(userId), file), { force: true }).catch(() => undefined) : undefined)

const rows = (userId: string) => db.select().from(styleTemplates).where(eq(styleTemplates.userId, userId)).orderBy(asc(styleTemplates.name))
const load = async (userId: string, id: string) => {
  const [row] = await db.select().from(styleTemplates).where(and(eq(styleTemplates.id, id), eq(styleTemplates.userId, userId))).limit(1)
  if (!row) throw new HttpError(404, 'That style template no longer exists')
  return row
}
const loadDefault = async (userId: string) => (await db.select().from(styleTemplates).where(and(eq(styleTemplates.userId, userId), eq(styleTemplates.isDefault, true))).limit(1))[0]

export const listTemplates = async (userId: string): Promise<StyleTemplate[]> => (await rows(userId)).map((row) => ({
  id: row.id, name: row.name, look: (row.style as DocPatch).templateId as TemplateId | undefined, brand: (row.style as DocPatch).brand || '', isDefault: row.isDefault, updatedAt: row.updatedAt.toISOString(),
}))

/* Names are told apart without regard to capitals, because people and agents pick templates by name. */
const freeName = async (userId: string, given: unknown, except?: string) => {
  const name = String(given ?? '').normalize('NFC').replace(/\s+/g, ' ').trim()
  if (!name) throw new HttpError(400, 'Give the style template a name')
  if (name.length > 60) throw new HttpError(400, 'Use a name of 60 letters or fewer')
  const others = await rows(userId)
  if (others.some((row) => row.id !== except && row.name.toLowerCase() === name.toLowerCase())) throw new HttpError(409, `You already have a style template called ${name}`)
  if (!except && others.length >= MOST) throw new HttpError(400, `You can keep up to ${MOST} style templates. Delete one first.`)
  return name
}

/* Copy a song's style, with its own copy of the logo, so the template outlives the song. */
const styleOf = async (userId: string, row: Project) => {
  const doc = await readProjectDoc(row.ownerId, row.id)
  const style: DocPatch = {}
  for (const key of styleKeys) if (doc[key] !== undefined) Object.assign(style, { [key]: doc[key] })
  const [logo] = doc.bar?.logo ? await db.select().from(assets).where(and(eq(assets.id, doc.bar.logo), eq(assets.projectId, row.id))).limit(1) : []
  if (style.bar) style.bar = { ...style.bar, logo: '' }
  if (!logo) return { style, logoFile: null, logoName: null }
  if (env.assetsInMedia) await mediaReady()
  const logoFile = `${newId()}${path.extname(logo.relPath)}`
  await fsp.mkdir(logoDir(userId), { recursive: true })
  await fsp.copyFile(path.join(projectDir(row.ownerId, row.id), logo.relPath), path.join(logoDir(userId), logoFile))
    .catch(() => { throw new HttpError(404, 'The logo file of this song is missing. Add it again, then save.') })
  return { style, logoFile, logoName: logo.originalName }
}

export const createTemplate = async (userId: string, given: unknown, row: Project) => {
  const name = await freeName(userId, given)
  const id = newId()
  await db.insert(styleTemplates).values({ id, userId, name, ...await styleOf(userId, row) })
  return id
}

export const updateTemplate = async (userId: string, id: string, row: Project) => {
  const before = await load(userId, id)
  await db.update(styleTemplates).set({ ...await styleOf(userId, row), updatedAt: new Date() }).where(eq(styleTemplates.id, id))
  await dropLogo(userId, before.logoFile)
}

export const changeTemplate = async (userId: string, id: string, change: { name?: unknown; isDefault?: unknown }) => {
  await load(userId, id)
  const name = change.name === undefined ? undefined : await freeName(userId, change.name, id)
  await db.transaction(async (tx) => {
    if (change.isDefault === true) await tx.update(styleTemplates).set({ isDefault: false }).where(eq(styleTemplates.userId, userId))
    const set = { ...(name ? { name } : {}), ...(typeof change.isDefault === 'boolean' ? { isDefault: change.isDefault } : {}) }
    if (Object.keys(set).length) await tx.update(styleTemplates).set(set).where(eq(styleTemplates.id, id))
  })
}

export const deleteTemplate = async (userId: string, id: string) => {
  const row = await load(userId, id)
  await db.delete(styleTemplates).where(eq(styleTemplates.id, id))
  await dropLogo(userId, row.logoFile)
}

const readStyle = (template: Template) => {
  const parsed = parsePatch(template.style)
  if (!('error' in parsed)) return parsed.patch
  console.error(`The style template "${template.name}" cannot be used: ${parsed.error}`)
  return null
}

/* Lay a template, or the default one, over a new song. Returns what is still to do once the song exists. */
export const startWithTemplate = async (userId: string, doc: ProjectDoc, id?: string) => {
  const template = id ? await load(userId, id) : await loadDefault(userId)
  const style = template && readStyle(template)
  if (!template || !style) return null
  for (const key of styleKeys) if (style[key] !== undefined) Object.assign(doc, { [key]: style[key] })
  return {
    name: template.name,
    addLogo: async (projectId: string) => {
      if (!template.logoFile || !doc.bar) return
      const bar = doc.bar
      const [row] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1)
      const logo = await placeLogo(row, template)
      await editProjectDoc(userId, projectId, (song) => { song.bar = { ...bar, ...song.bar, logo } })
    },
  }
}

/* Put a template's logo in a song. A song that already holds the same picture keeps using that one. */
const placeLogo = async (row: Project, { userId, logoFile, logoName }: Template) => {
  const file = path.join(logoDir(userId), logoFile as string)
  const wanted = await fsp.readFile(file)
  for (const logo of await db.select().from(assets).where(and(eq(assets.projectId, row.id), eq(assets.kind, 'logo')))) {
    const held = await fsp.readFile(path.join(projectDir(row.ownerId, row.id), logo.relPath)).catch(() => null)
    if (held?.equals(wanted)) return logo.id
  }
  return (await storeMedia(row, { stream: fs.createReadStream(file), isCut: () => false, filename: logoName || path.basename(file), mimetype: '', role: 'logo' })).id
}

/* Give a song the style a new song made from this template would start with. Everything else in it stays. */
export const applyTemplate = async (userId: string, row: Project, id?: string, expected?: number) => {
  const template = id ? await load(userId, id) : await loadDefault(userId)
  if (!template) throw new HttpError(404, 'No style template is set for new songs. Choose one by name.')
  const saved = readStyle(template)
  if (!saved) throw new HttpError(409, 'This style template could not be read. Update it from a song.')
  const style = { ...blankDoc('', '', 'auto'), ...saved }
  if (expected !== undefined && (await readRevision(row.id)) !== expected) throw new RevisionConflict()
  if (env.assetsInMedia) await mediaReady()
  let logo: string | null = ''
  if (template.logoFile) {
    logo = await placeLogo(row, template).catch((error) => {
      console.error('The logo of a style template was not added', error)
      return null
    })
  }
  await editProjectDoc(row.ownerId, row.id, (doc) => {
    // Without the template's logo, the song keeps the one it has.
    const keep = logo ?? doc.bar?.logo ?? ''
    for (const key of styleKeys) Object.assign(doc, { [key]: style[key] })
    if (doc.bar) doc.bar = { ...doc.bar, logo: keep }
    doc.filmSource = 'studio'
  })
  return { name: template.name, logoMissing: logo === null }
}
