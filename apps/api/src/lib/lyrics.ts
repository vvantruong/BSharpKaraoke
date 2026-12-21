import type { LyricLine, LyricWord } from '@bsharp/shared'

export type TimedWord = {
  w: string
  fs: number
  fe: number
}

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

export const normalizeWord = (value: string) =>
  value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}]+/gu, '')

const lcsPairs = (left: string[], right: string[]) => {
  const rows = left.length
  const cols = right.length
  const table = Array.from({ length: rows + 1 }, () => Array<number>(cols + 1).fill(0))
  for (let i = 1; i <= rows; i += 1) {
    for (let j = 1; j <= cols; j += 1) {
      table[i][j] = left[i - 1] && left[i - 1] === right[j - 1]
        ? table[i - 1][j - 1] + 1
        : Math.max(table[i - 1][j], table[i][j - 1])
    }
  }
  const pairs: Array<[number, number]> = []
  let i = rows
  let j = cols
  while (i > 0 && j > 0) {
    if (left[i - 1] && left[i - 1] === right[j - 1]) {
      pairs.push([i - 1, j - 1])
      i -= 1
      j -= 1
      continue
    }
    if (table[i - 1][j] >= table[i][j - 1]) i -= 1
    else j -= 1
  }
  return pairs.reverse()
}

const interpolateWord = (index: number, words: LyricWord[], duration: number): LyricWord => {
  const previous = [...words.slice(0, index)].reverse().find((word) => word.fe > word.fs)
  const next = words.slice(index + 1).find((word) => word.fe > word.fs)
  const start = previous ? previous.fe : 0
  const end = next ? next.fs : duration
  const gapWords = words.slice(index).findIndex((word, offset) => offset > 0 && word.fe > word.fs)
  const spanCount = gapWords === -1 ? words.length - index : gapWords
  const span = Math.max(0.12, (end - start) / Math.max(1, spanCount))
  const fs = start + 0.02
  return { w: words[index].w, fs: Number(fs.toFixed(3)), fe: Number(Math.min(duration, fs + span - 0.02).toFixed(3)) }
}

export const alignLyricsToWords = (lines: LyricLine[], heard: TimedWord[], duration: number): LyricLine[] => {
  const lyricWords = lines.flatMap((line) => line.w.map((word) => word.w))
  if (!lyricWords.length) return lines
  if (!heard.length) return draftTimings(lines.map((line) => line.text), duration)

  const pairs = lcsPairs(lyricWords.map(normalizeWord), heard.map((word) => normalizeWord(word.w)))
  const assigned: Array<TimedWord | null> = lyricWords.map(() => null)
  for (const [lyricIndex, heardIndex] of pairs) assigned[lyricIndex] = heard[heardIndex]

  const timed: LyricWord[] = lyricWords.map((w, index) => {
    const match = assigned[index]
    if (!match) return { w, fs: 0, fe: 0 }
    return { w, fs: match.fs, fe: Math.max(match.fe, match.fs + 0.08) }
  })

  for (let index = 0; index < timed.length; index += 1) {
    if (timed[index].fe > timed[index].fs) continue
    timed[index] = interpolateWord(index, timed, duration)
  }

  let cursor = 0
  return lines.map((line) => {
    const words = timed.slice(cursor, cursor + line.w.length)
    cursor += line.w.length
    return { ...line, text: words.map((word) => word.w).join(' '), w: words }
  })
}

export const linesFromHeardWords = (heard: TimedWord[]): LyricLine[] => {
  if (!heard.length) return []
  const lines: LyricLine[] = []
  let current: LyricWord[] = []
  const flush = () => {
    if (!current.length) return
    lines.push({ text: current.map((word) => word.w).join(' '), w: current })
    current = []
  }
  heard.forEach((word, index) => {
    current.push({ w: word.w, fs: word.fs, fe: word.fe })
    const next = heard[index + 1]
    const pause = next ? next.fs - word.fe : 99
    if (current.length >= 8 || pause >= 0.55) flush()
  })
  flush()
  return lines
}

export const lyricsToText = (lines: LyricLine[]) => lines.map((line) => line.text).join('\n')
