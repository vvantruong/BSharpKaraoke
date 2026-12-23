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

/* ---------------------------------------------------------------- lyric sheets */

export type SheetLine = { text: string; chorus: boolean; at?: number }

const SECTION = /^[[(]?\s*(verse|chorus|pre-?chorus|post-?chorus|bridge|intro|outro|hook|refrain|interlude|instrumental|solo|coda|điệp khúc|điệp|đk|phiên khúc|lời|đoạn)\b[\s\d.:x)\]-]*(?:[:\]].*)?$/iu
const CHORUS = /chorus|hook|refrain|điệp|đk/iu
const NOT_CHORUS = /pre-?chorus|post-?chorus/iu
const CHORD = /^\(?[A-G][#b♯♭]?(?:maj|min|m|M|dim|aug|sus|add)?\d*(?:sus\d|add\d|b\d|#\d)*(?:\/[A-G][#b♯♭]?)?\)?$/u
const CREDIT = /^(lyrics? by|written by|composer|producer|artist|album|title|sáng tác|nhạc sĩ|trình bày|ca sĩ|https?:\/\/|www\.)/iu
const STAMP = /\[(\d{1,2}):(\d{2}(?:[.:]\d{1,3})?)\]/g
const MAX_WORDS = 10

const splitLong = (text: string): string[] => {
  const words = text.split(/\s+/)
  if (words.length <= MAX_WORDS) return [text]
  const middle = words.length / 2
  let cut = Math.round(middle)
  let best = Infinity
  words.forEach((word, index) => {
    const at = index + 1
    if (at < 3 || words.length - at < 3) return
    const distance = Math.abs(at - middle) - (/[,;:.!?…]$/.test(word) ? 4 : 0)
    if (distance < best) { best = distance; cut = at }
  })
  return [...splitLong(words.slice(0, cut).join(' ')), ...splitLong(words.slice(cut).join(' '))]
}

/* Turns a pasted lyric sheet into singable lines: no chords, headings, credits or timestamps. */
export const parseLyricSheet = (raw: string): SheetLine[] => {
  const blocks: SheetLine[][] = [[]]
  let chorus = false
  for (const source of raw.replace(/\u00a0/g, ' ').normalize('NFC').split(/\r?\n/)) {
    const stamps = [...source.matchAll(STAMP)].map((m) => Number(m[1]) * 60 + Number(m[2].replace(':', '.')))
    let line = source.replace(STAMP, '').replace(/<\d{1,2}:\d{2}[.:]\d+>/g, '').trim()
    if (!line) {
      if (!source.trim() && blocks[blocks.length - 1].length) blocks.push([])
      continue
    }
    if (SECTION.test(line)) {
      chorus = CHORUS.test(line) && !NOT_CHORUS.test(line)
      if (blocks[blocks.length - 1].length) blocks.push([])
      continue
    }
    if (CREDIT.test(line) || /^\[(ti|ar|al|by|offset|length|re|ve):/i.test(line)) continue
    const tokens = line.split(/\s+/)
    const chords = tokens.filter((token) => CHORD.test(token) || /^[|\-–%]+$/.test(token)).length
    if (chords === tokens.length && !(tokens.length === 1 && /^A$/.test(tokens[0]))) continue
    line = line.replace(/\[([^\]]*)\]/g, (whole, inner: string) => (CHORD.test(inner.trim()) ? '' : whole))
    const repeat = line.match(/[[(]?\s*(?:x\s*(\d)|(\d)\s*x)\s*[\])]?\s*$/i)
    const times = repeat ? Math.min(4, Number(repeat[1] || repeat[2])) : 1
    if (repeat) line = line.slice(0, repeat.index)
    line = line.replace(/\s+/g, ' ').trim()
    if (!/[\p{L}\p{N}]/u.test(line)) continue
    const block = blocks[blocks.length - 1]
    if (stamps.length) {
      stamps.forEach((at) => block.push({ text: line, chorus, at }))
      continue
    }
    for (let i = 0; i < times; i += 1) splitLong(line).forEach((text) => block.push({ text, chorus }))
  }
  // Without headings, a verse that comes back word for word is the chorus.
  const keys = blocks.map((block) => block.map((line) => normalizeWord(line.text)).join('|'))
  if (!blocks.flat().some((line) => line.chorus)) {
    blocks.forEach((block, index) => {
      if (block.length > 1 && keys.filter((key) => key === keys[index]).length > 1) block.forEach((line) => { line.chorus = true })
    })
  }
  const lines = blocks.flat()
  return lines.some((line) => line.at !== undefined) ? lines.sort((a, b) => (a.at ?? 0) - (b.at ?? 0)) : lines
}

/* First guess at timing. LRC timestamps win when the sheet has them. */
export const timeSheet = (sheet: SheetLine[], duration: number): LyricLine[] => {
  const length = duration || 180
  if (sheet.length && sheet.every((line) => line.at !== undefined)) {
    return sheet.map((line, index) => {
      const words = line.text.split(' ')
      const start = line.at as number
      const next = sheet[index + 1]?.at ?? length
      const step = Math.min(0.55, Math.max(0.12, (next - start) / words.length))
      return {
        text: line.text,
        chorus: line.chorus,
        w: words.map((w, i) => ({ w, fs: Number((start + i * step).toFixed(3)), fe: Number((start + (i + 1) * step - 0.02).toFixed(3)) })),
      }
    })
  }
  return draftTimings(sheet.map((line) => line.text), length).map((line, index) => ({ ...line, chorus: sheet[index].chorus }))
}

/* Break timed words into lines at the pauses a singer takes, 3 to 8 words where possible. */
export const phraseLines = (words: LyricWord[]): LyricLine[] => {
  const best: { cost: number; from: number }[] = [{ cost: 0, from: 0 }]
  for (let end = 1; end <= words.length; end += 1) {
    const gap = end < words.length ? Math.max(0, words[end].fs - words[end - 1].fe) : 2
    const reward = Math.min(gap, 1.2) * 5
      + (/[,;:.!?…]$/.test(words[end - 1].w) ? 1.5 : 0)
      + (/^\p{Lu}/u.test(words[end]?.w || '') ? 1.5 : 0)
    best[end] = { cost: Infinity, from: 0 }
    for (let n = 1; n <= Math.min(11, end); n += 1) {
      const size = 1.2 + Math.max(0, 3 - n) * 2.5 + Math.max(0, n - 8) * 2 + Math.abs(n - 6) * 0.15
      const cost = best[end - n].cost + size - reward
      if (cost < best[end].cost) best[end] = { cost, from: end - n }
    }
  }
  const lines: LyricLine[] = []
  for (let end = words.length; end > 0; end = best[end].from) {
    const w = words.slice(best[end].from, end)
    lines.unshift({ text: w.map((word) => word.w).join(' '), w })
  }
  return lines
}
