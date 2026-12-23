import fs from 'node:fs/promises'
import path from 'node:path'
import { env } from '../env.js'
import { projectDir, readFilmJs, readProjectDoc, writeFilmJs, writeProjectDoc } from './project-fs.js'
import { db } from '../db/client.js'
import { assets } from '../db/schema.js'
import { eq } from 'drizzle-orm'
import type { ProjectDoc, TemplateId } from '@bsharp/shared'
import { probeDuration } from './timeline.js'
import { writeSpectrum } from './audio-analysis.js'
import { HttpError } from './errors.js'
import { readVersionDoc, versionBlocker, versionFiles } from './song-versions.js'
import { isTemplateId, readStarterFilm } from './templates.js'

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
  if (changed) await writeProjectDoc(userId, projectId, doc)
  return { doc, rows, media }
}

/* The page for one version: the master's film with that version's subtitle, sound and spectrum. */
export const compileVersion = async (userId: string, projectId: string, versionId: string) => {
  const dir = projectDir(userId, projectId)
  await compileProject(userId, projectId)
  const { doc, version } = await readVersionDoc({ id: projectId, ownerId: userId }, versionId)
  const blocker = versionBlocker(version)
  if (blocker) throw new HttpError(400, blocker)
  const files = versionFiles(versionId)
  const [master, page] = await Promise.all(['project-data.js', 'karaoke.html'].map((name) => fs.readFile(path.join(dir, name), 'utf8')))
  const { assets: media, instrumental } = JSON.parse(master.slice(master.indexOf('{'))) as { assets: unknown; instrumental: unknown }
  await fs.writeFile(path.join(dir, files.data), `window.PROJECT = ${JSON.stringify({ ...doc, assets: media, instrumental }).replace(/</g, '\\u003c')}\n`)
  await writeSpectrum(dir, doc.audio, files.spectrum)
  await fs.writeFile(path.join(dir, files.page), page.replace('./project-data.js', `./${files.data}`).replace('./spectrum.js"', `./${files.spectrum}"`))
  return { doc, page: files.page }
}

export const writeProjectData = async (userId: string, projectId: string) => {
  const { doc, rows, media } = await hydrateProjectDoc(userId, projectId)
  const logos = rows.filter((row) => row.kind === 'logo' && row.id === doc.bar?.logo).map((row) => ({ id: row.id, kind: row.kind, src: row.relPath }))
  const payload = { ...doc, assets: [...media, ...logos], instrumental: [] as { a: number; b: number }[] }
  const dir = projectDir(userId, projectId)
  await fs.writeFile(path.join(dir, 'project-data.js'), `window.PROJECT = ${JSON.stringify(payload).replace(/</g, '\\u003c')}\n`)
  return payload
}

export const resolveTemplateId = (value?: string): TemplateId =>
  value && isTemplateId(value) ? value : 'cinematic'

/* Projects from before the studio looks have no filmSource. If AI produced them, keep playing that film. */
export const filmSourceOf = (doc: ProjectDoc) => doc.filmSource || (doc.produced ? 'ai' : 'studio')

const writeFilmScript = async (userId: string, projectId: string, doc: ProjectDoc) => {
  const stored = filmSourceOf(doc) === 'ai' ? await readFilmJs(userId, projectId) : ''
  await fs.writeFile(path.join(projectDir(userId, projectId), 'film.js'), stored.trim() ? stored : '/* The studio look in film-runtime.js draws this film. */\n')
}

export const compileProject = async (userId: string, projectId: string) => {
  const dir = projectDir(userId, projectId)
  await fs.mkdir(dir, { recursive: true })
  await Promise.all(['sing-along.js', 'film-runtime.js', 'equalizer.js', 'mascots.js'].map((name) =>
    fs.copyFile(path.join(env.runtimeDir, name), path.join(dir, name))))
  const doc = await writeProjectData(userId, projectId)
  await writeFilmScript(userId, projectId, doc)
  await writeSpectrum(dir, doc.audio)
  const template = await fs.readFile(path.join(env.runtimeDir, 'karaoke.template.html'), 'utf8')
  const title = doc.title.replace(/[<>&]/g, '')
  await fs.writeFile(path.join(dir, 'karaoke.html'), template.replace('{{TITLE}}', () => title))
  return path.join(dir, 'karaoke.html')
}

export const installStarterFilm = async (userId: string, projectId: string, templateId: TemplateId) => {
  await writeFilmJs(userId, projectId, await readStarterFilm(templateId))
  await writeProjectData(userId, projectId)
}
