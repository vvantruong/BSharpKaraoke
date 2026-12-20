import type { LyricLine } from '@bsharp/shared'

export const parseLyricText = (text: string): string[] =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

export const draftTimings = (lines: string[], duration: number): LyricLine[] => {
  if (!lines.length || duration <= 0) return []
  const start = Math.min(8, duration * 0.08)
  const end = Math.max(start + 1, duration - 4)
  const span = end - start
  return lines.map((text, index) => {
    const words = text.split(/\s+/).filter(Boolean)
    const lineStart = start + (span * index) / lines.length
    const lineEnd = start + (span * (index + 1)) / lines.length
    const wordSpan = (lineEnd - lineStart) / Math.max(1, words.length)
    return {
      text,
      w: words.map((w, wi) => ({
        w,
        fs: Number((lineStart + wi * wordSpan).toFixed(3)),
        fe: Number((lineStart + (wi + 1) * wordSpan - 0.02).toFixed(3)),
      })),
    }
  })
}
