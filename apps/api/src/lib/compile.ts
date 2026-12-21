import fs from 'node:fs/promises'
import path from 'node:path'
import { env } from '../env.js'
import { projectDir, readFilmJs, readProjectDoc, writeFilmJs, writeProjectDoc } from './project-fs.js'
import { db } from '../db/client.js'
import { assets } from '../db/schema.js'
import { eq } from 'drizzle-orm'
import type { ProjectDoc, TemplateId } from '@bsharp/shared'
import { buildShots, probeDuration } from './timeline.js'
import { isTemplateId, readTemplateFiles } from './templates.js'

export const hydrateProjectDoc = async (userId: string, projectId: string) => {
  const doc = await readProjectDoc(userId, projectId)
  const rows = await db.select().from(assets).where(eq(assets.projectId, projectId))
  const media = rows
    .filter((row) => row.kind === 'still' || row.kind === 'clip')
    .map((row) => ({ id: row.id, kind: row.kind, src: row.relPath }))
  let changed = false
  const legacy = doc as ProjectDoc & { vocal?: string; instrumental?: string }
  if (typeof legacy.instrumental === 'string') {
    doc.instrumentalStem = legacy.instrumental
    delete legacy.instrumental
    changed = true
  }
  if (typeof legacy.vocal === 'string') {
    doc.vocalStem = legacy.vocal
    delete legacy.vocal
    changed = true
  }
  if (doc.instrumentalStem && doc.audio !== doc.instrumentalStem) {
    doc.audio = doc.instrumentalStem
    changed = true
  }
  if ((!doc.duration || doc.duration < 1) && doc.audio) {
    const duration = await probeDuration(path.join(projectDir(userId, projectId), doc.audio))
    if (duration) {
      doc.duration = duration
      changed = true
    }
  }
  if (media.length && !doc.shots?.some((shot) => shot.plate)) {
    doc.shots = buildShots(doc.duration, media)
    changed = true
  }
  if (changed) await writeProjectDoc(userId, projectId, doc)
  return { doc, rows, media }
}

export const writeProjectData = async (userId: string, projectId: string) => {
  const { doc, media } = await hydrateProjectDoc(userId, projectId)
  const payload = { ...doc, assets: media, instrumental: [] }
  const dir = projectDir(userId, projectId)
  await fs.writeFile(path.join(dir, 'project-data.js'), `window.PROJECT = ${JSON.stringify(payload).replace(/</g, '\\u003c')}\n`)
  return payload
}

export const resolveTemplateId = (value?: string): TemplateId =>
  value && isTemplateId(value) ? value : 'cinematic'

export const ensureFilmScript = async (userId: string, projectId: string) => {
  const dir = projectDir(userId, projectId)
  const filmPath = path.join(dir, 'film.js')
  const stored = await readFilmJs(userId, projectId)
  if (stored.trim()) {
    await fs.writeFile(filmPath, stored)
    return filmPath
  }
  const doc = await readProjectDoc(userId, projectId)
  const templateId = resolveTemplateId(doc.templateId)
  const filmJs = await fs.readFile(path.join(env.runtimeDir, 'templates', templateId, 'film.js'), 'utf8')
  await writeFilmJs(userId, projectId, filmJs)
  return filmPath
}

export const renderKaraokeHtml = async (userId: string, projectId: string) => {
  const { doc } = await hydrateProjectDoc(userId, projectId)
  await writeProjectData(userId, projectId)
  await ensureFilmScript(userId, projectId)
  const template = await fs.readFile(path.join(env.runtimeDir, 'karaoke.template.html'), 'utf8')
  return template.replace('{{TITLE}}', doc.title.replace(/[<>]/g, ''))
}

export const compileProject = async (userId: string, projectId: string) => {
  const dir = projectDir(userId, projectId)
  await fs.mkdir(dir, { recursive: true })
  await fs.copyFile(path.join(env.runtimeDir, 'sing-along.js'), path.join(dir, 'sing-along.js'))
  await fs.copyFile(path.join(env.runtimeDir, 'film-runtime.js'), path.join(dir, 'film-runtime.js'))
  const html = await renderKaraokeHtml(userId, projectId)
  await fs.writeFile(path.join(dir, 'karaoke.html'), html)
  return path.join(dir, 'karaoke.html')
}

export const installTemplate = async (userId: string, projectId: string, templateId: TemplateId) => {
  const dir = projectDir(userId, projectId)
  const files = await readTemplateFiles(templateId)
  await fs.copyFile(path.join(env.runtimeDir, 'sing-along.js'), path.join(dir, 'sing-along.js'))
  await writeFilmJs(userId, projectId, files.filmJs)
  await writeProjectData(userId, projectId)
  return files
}
