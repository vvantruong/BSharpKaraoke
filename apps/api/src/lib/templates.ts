import fs from 'node:fs/promises'
import path from 'node:path'
import type { LyricStyleId, TemplateId } from '@bsharp/shared'
import { lyricStyleIds, templateIds } from '@bsharp/shared'
import { env } from '../env.js'

export type TemplateManifest = {
  id: TemplateId
  name: string
  description: string
}

export const lyricStyles: { id: LyricStyleId; name: string; description: string }[] = [
  { id: 'bounce-ball', name: 'Bounce ball', description: 'A red ball lands on each sung word.' },
  { id: 'fill-sweep', name: 'Fill sweep', description: 'Sung words fill with the accent color as they are sung.' },
  { id: 'dual-line', name: 'Dual line', description: 'Two lyric rows with a bouncing ball and count-in.' },
]

export const isTemplateId = (value: string): value is TemplateId => templateIds.includes(value as TemplateId)
export const isLyricStyleId = (value: string): value is LyricStyleId => lyricStyleIds.includes(value as LyricStyleId)

export const templateDir = (templateId: TemplateId) => path.join(env.runtimeDir, 'templates', templateId)

export const listTemplates = async (): Promise<TemplateManifest[]> => {
  const rows: TemplateManifest[] = []
  for (const id of templateIds) {
    const raw = await fs.readFile(path.join(templateDir(id), 'manifest.json'), 'utf8')
    rows.push(JSON.parse(raw) as TemplateManifest)
  }
  return rows
}

export const readTemplateFiles = async (templateId: TemplateId) => {
  const dir = templateDir(templateId)
  const [manifest, karaokeHtml, filmJs] = await Promise.all([
    fs.readFile(path.join(dir, 'manifest.json'), 'utf8'),
    fs.readFile(path.join(dir, 'karaoke.html'), 'utf8'),
    fs.readFile(path.join(dir, 'film.js'), 'utf8'),
  ])
  return {
    manifest: JSON.parse(manifest) as TemplateManifest,
    karaokeHtml,
    filmJs,
  }
}
