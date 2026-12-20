import fs from 'node:fs/promises'
import path from 'node:path'
import { env } from '../env.js'
import type { ProjectDoc } from '@bsharp/shared'
import { defaultPalette } from '@bsharp/shared'

export const projectDir = (userId: string, projectId: string) =>
  path.join(env.dataDir, 'users', userId, 'projects', projectId)

export const ensureProjectDir = async (userId: string, projectId: string) => {
  const dir = projectDir(userId, projectId)
  await fs.mkdir(path.join(dir, 'assets/audio'), { recursive: true })
  await fs.mkdir(path.join(dir, 'assets/stills'), { recursive: true })
  await fs.mkdir(path.join(dir, 'assets/clips'), { recursive: true })
  await fs.mkdir(path.join(dir, 'lyrics'), { recursive: true })
  await fs.mkdir(path.join(dir, 'exports'), { recursive: true })
  return dir
}

export const readProjectDoc = async (userId: string, projectId: string): Promise<ProjectDoc> => {
  const file = path.join(projectDir(userId, projectId), 'project.json')
  return JSON.parse(await fs.readFile(file, 'utf8')) as ProjectDoc
}

export const writeProjectDoc = async (userId: string, projectId: string, doc: ProjectDoc) => {
  const dir = await ensureProjectDir(userId, projectId)
  await fs.writeFile(path.join(dir, 'project.json'), JSON.stringify(doc, null, 2))
  await fs.writeFile(path.join(dir, 'lyrics/lyrics.json'), JSON.stringify(doc.lyrics, null, 2))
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
  brand: 'B# Production',
  palette: defaultPalette,
  shots: [],
  lyrics: [],
})
