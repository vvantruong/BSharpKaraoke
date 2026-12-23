import { needsCheck, type LyricLine, type ProjectDoc } from '@bsharp/shared'

const r3 = (value: number) => Math.round(value * 1000) / 1000
const startOf = (line: LyricLine) => line.w[0]?.fs ?? 0
const endOf = (line: LyricLine) => line.w[line.w.length - 1]?.fe ?? 0

export const weakSpots = (doc: ProjectDoc) => doc.lyrics.reduce((sum, line) => sum + line.w.filter((_, wi) => needsCheck(line, wi)).length, 0)

/* Faster than this per word is hard to sing, and usually means the timing is off. */
const RUSHED = 0.13

export const reviewLyrics = (doc: ProjectDoc) => doc.lyrics.map((line, i) => {
  const problems: string[] = []
  const weak = line.w.map((_, wi) => wi).filter((wi) => needsCheck(line, wi))
  if (weak.length) problems.push('Unsure of the time of marked words')
  if (line.w.length > 2 && (endOf(line) - startOf(line)) / line.w.length < RUSHED) problems.push('Very fast, the timing may be off')
  if (i && startOf(line) < endOf(doc.lyrics[i - 1]) - 0.05) problems.push('Starts before the line above ends')
  if (line.w.length > 12) problems.push('Long line, hard to read while singing')
  return {
    line: i + 1, from: startOf(line), to: endOf(line), text: line.text,
    ...(line.chorus ? { chorus: true } : {}),
    ...(problems.length ? { problems } : {}),
    // Word times only where they are needed, to keep the answer short.
    ...(weak.length ? { words: line.w.map((word, wi) => ({ word: wi + 1, text: word.w, from: word.fs, to: word.fe, ...(weak.includes(wi) ? { unsure: true } : {}) })) } : {}),
  }
})

type Fix = { line: number; text?: string; from?: number; to?: number; words?: { word: number; from: number; to: number }[]; chorus?: boolean; remove?: boolean }

const fixLine = (line: LyricLine, fix: Fix): LyricLine => {
  const at = `Line ${fix.line}`
  let next = { ...line, ...(fix.chorus === undefined ? {} : { chorus: fix.chorus }) }
  if (fix.text) {
    const words = fix.text.split(/\s+/)
    const [start, end] = [startOf(line), endOf(line)]
    const step = (end - start) / words.length
    next = {
      ...next,
      text: words.join(' '),
      w: words.length === line.w.length
        ? line.w.map((word, i) => ({ ...word, w: words[i] }))
        : words.map((w, i) => ({ w, fs: r3(start + i * step), fe: r3(start + (i + 1) * step - Math.min(0.02, step / 4)) })),
    }
  }
  if (fix.from !== undefined || fix.to !== undefined) {
    const [start, end] = [startOf(next), endOf(next)]
    const from = fix.from ?? start
    const to = fix.to ?? from + (end - start)
    if (to - from < 0.1) throw new Error(`${at} must end after it starts`)
    const scale = (to - from) / Math.max(0.01, end - start)
    next.w = next.w.map((word) => ({ w: word.w, fs: r3(from + (word.fs - start) * scale), fe: r3(from + (word.fe - start) * scale) }))
  }
  if (fix.words) {
    const w = [...next.w]
    fix.words.forEach((word) => {
      if (!w[word.word - 1]) throw new Error(`${at} has no word ${word.word}`)
      if (word.to <= word.from) throw new Error(`${at}, word ${word.word} must end after it starts`)
      w[word.word - 1] = { w: w[word.word - 1].w, fs: r3(word.from), fe: r3(word.to) }
    })
    next.w = w
  }
  next.w.forEach((word, i) => {
    if (i && word.fs < next.w[i - 1].fs) throw new Error(`${at}, word ${i + 1} would start before the word ahead of it`)
  })
  // Words never overlap: an earlier one gives way.
  next.w = next.w.map((word, i) => (next.w[i + 1] && word.fe > next.w[i + 1].fs ? { ...word, fe: next.w[i + 1].fs } : word))
  return next
}

export const applyFixes = (doc: ProjectDoc, fixes: Fix[]) => {
  const byLine = new Map<number, Fix>()
  fixes.forEach((fix) => {
    if (!doc.lyrics[fix.line - 1]) throw new Error(`There is no line ${fix.line}`)
    if (byLine.has(fix.line)) throw new Error(`Line ${fix.line} is listed twice. Put its changes in one fix.`)
    byLine.set(fix.line, fix)
  })
  const lines = doc.lyrics.flatMap((line, i) => {
    const fix = byLine.get(i + 1)
    if (!fix) return [line]
    if (fix.remove) return []
    const next = fixLine(line, fix)
    if (doc.duration && endOf(next) > doc.duration + 0.5) throw new Error(`Line ${fix.line} would run past the end of the song (${doc.duration.toFixed(1)} s)`)
    return [next]
  })
  return lines.sort((a, b) => startOf(a) - startOf(b))
}
