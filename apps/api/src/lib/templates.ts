import fs from 'node:fs/promises'
import path from 'node:path'
import type { TemplateId } from '@bsharp/shared'
import { templateIds } from '@bsharp/shared'
import { env } from '../env.js'

export const isTemplateId = (value: string): value is TemplateId => templateIds.includes(value as TemplateId)

/* A complete example film the AI director starts from. */
export const readStarterFilm = (templateId: TemplateId) =>
  fs.readFile(path.join(env.runtimeDir, 'templates', templateId === 'album' ? 'album' : 'cinematic', 'film.js'), 'utf8')
