import { z } from 'zod'
import { editableKeys, equalizerIds, lyricFontIds, lyricStyleIds, shotMotions, templateIds, type DocPatch, type ProjectDoc } from '@bsharp/shared'

const ids = <T extends string>(values: readonly T[]) => z.enum(values as unknown as [T, ...T[]])
const color = z.string().regex(/^#[0-9a-f]{6}$/i)
const seconds = z.number().finite().min(0).max(36000)
const unit = z.number().finite().min(0).max(1)

const word = z.object({ w: z.string().max(120), fs: seconds, fe: seconds, q: unit.optional() })
const line = z.object({ text: z.string().max(2000), chorus: z.boolean().optional(), w: z.array(word).max(200) })
const shot = z.object({
  id: z.string().max(80),
  from: seconds,
  to: seconds,
  kind: z.enum(['title', 'plate']),
  plate: z.string().max(80).optional(),
  kb: z.array(z.number().finite()).length(6),
  trans: z.enum(['cut', 'fade', 'dissolve']),
  fade: z.number().finite().min(0).max(10),
  label: z.string().max(200),
  motion: ids(shotMotions.map((item) => item.id)).optional(),
  focus: z.tuple([unit, unit]).optional(),
  fit: z.enum(['cover', 'contain']).optional(),
  dim: unit.optional(),
  blur: unit.optional(),
  mono: z.boolean().optional(),
  clipStart: seconds.optional(),
})

const patchSchema = z.object({
  title: z.string().trim().min(1).max(200),
  artist: z.string().max(200),
  language: z.string().max(12),
  templateId: ids(templateIds),
  lyricStyle: ids(lyricStyleIds),
  lyricFont: ids(lyricFontIds),
  lyricScale: z.number().min(0.6).max(1.3),
  equalizer: z.object({
    type: ids(equalizerIds),
    position: z.enum(['bottom', 'middle', 'top']),
    color: z.union([z.literal(''), color]),
    size: z.number().min(0.3).max(2),
    opacity: unit,
  }),
  instructions: z.string().max(4000),
  filmSource: z.enum(['studio', 'ai']),
  brand: z.string().max(60),
  palette: z.object({ ink: color, light: color, accent: color, ball: color }),
  shots: z.array(shot).max(500),
  lyrics: z.array(line).max(1000),
}).partial()

export const parsePatch = (value: unknown): { patch: DocPatch } | { error: string } => {
  const result = patchSchema.safeParse(value)
  if (result.success) return { patch: result.data as DocPatch }
  const issue = result.error.issues[0]
  return { error: `${issue.path.join('.')}: ${issue.message}` }
}

export const applyPatch = (doc: ProjectDoc, patch: DocPatch) => {
  for (const key of editableKeys) {
    if (patch[key] !== undefined) Object.assign(doc, { [key]: patch[key] })
  }
  return doc
}
