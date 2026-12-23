import fs from 'node:fs/promises'
import path from 'node:path'
import { eq } from 'drizzle-orm'
import type { ProjectDoc } from '@bsharp/shared'
import { defaultEqualizer, defaultPalette } from '@bsharp/shared'
import { db } from '../db/client.js'
import { lyricDocs, projects } from '../db/schema.js'
import { env } from '../env.js'
import { newId } from './ids.js'

export const projectDir = (userId: string, projectId: string) =>
  path.join(env.dataDir, 'users', userId, 'projects', projectId)

export const ensureProjectDir = async (userId: string, projectId: string) => {
  const dir = projectDir(userId, projectId)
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
  if (row.doc) return row.doc as ProjectDoc
  try {
    const doc = await readDiskDoc(userId, projectId)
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

export const writeProjectDoc = async (userId: string, projectId: string, doc: ProjectDoc) => {
  await ensureProjectDir(userId, projectId)
  await db.update(projects).set({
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
    updatedAt: new Date(),
  }).where(eq(projects.id, projectId))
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
