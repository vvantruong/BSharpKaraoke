import type { LyricLine, LyricWord } from '@bsharp/shared'

/* Pure edits on timed lyrics. Lines stay in time order and words never overlap. */

const MIN = 0.08
const r3 = (value: number) => Math.round(value * 1000) / 1000

export const lineStart = (line: LyricLine) => line.w[0]?.fs ?? 0
export const lineEnd = (line: LyricLine) => line.w[line.w.length - 1]?.fe ?? 0
const build = (line: LyricLine, w: LyricWord[]): LyricLine => ({ ...line, w, text: w.map((word) => word.w).join(' ') })
const shiftLine = (line: LyricLine, by: number) => build(line, line.w.map((word) => ({ ...word, fs: r3(word.fs + by), fe: r3(word.fe + by) })))
const sorted = (lines: LyricLine[]) => [...lines].sort((a, b) => lineStart(a) - lineStart(b))

const spread = (words: string[], from: number, to: number): LyricWord[] => {
  const weights = words.map((word) => 2 + word.length)
  const total = weights.reduce((sum, value) => sum + value, 0)
  let at = from
  return words.map((w, i) => {
    const length = ((to - from) * weights[i]) / total
    const word = { w, fs: r3(at), fe: r3(at + Math.max(MIN / 2, length - 0.02)) }
    at += length
    return word
  })
}

/* Reorder: the lines in between slide over, each keeping its own rhythm and the pauses their places. */
export const moveLine = (lines: LyricLine[], from: number, to: number) => {
  if (from === to || !lines[from] || to < 0 || to >= lines.length) return lines
  const lo = Math.min(from, to)
  const hi = Math.max(from, to)
  const gaps = lines.slice(lo, hi).map((line, i) => lineStart(lines[lo + i + 1]) - lineEnd(line))
  const next = [...lines]
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved)
  let at = lineStart(lines[lo])
  for (let i = lo; i <= hi; i += 1) {
    next[i] = shiftLine(next[i], at - lineStart(next[i]))
    at = lineEnd(next[i]) + (gaps[i - lo] ?? 0)
  }
  return next
}

/* Words flow through fixed time slots, so moving a line break never disturbs the sync. */
export const moveWord = (lines: LyricLine[], from: [number, number], to: [number, number]) => {
  const slots = lines.flatMap((line) => line.w.map(({ fs, fe }) => ({ fs, fe })))
  const rows = lines.map((line) => line.w.map((word) => word.w))
  const [word] = rows[from[0]].splice(from[1], 1)
  if (word === undefined) return lines
  const at = from[0] === to[0] && to[1] > from[1] ? to[1] - 1 : to[1]
  rows[to[0]].splice(at, 0, word)
  let i = 0
  return lines
    .map((line, li) => build(line, rows[li].map((w) => ({ w, ...slots[i++] }))))
    .filter((line) => line.w.length)
}

export const setLineText = (lines: LyricLine[], index: number, text: string) => {
  const words = text.normalize('NFC').split(/\s+/).filter(Boolean)
  if (!words.length) return lines.filter((_, i) => i !== index)
  return lines.map((line, i) => {
    if (i !== index) return line
    if (words.length === line.w.length) return build(line, line.w.map((word, wi) => ({ ...word, w: words[wi] })))
    return build(line, spread(words, lineStart(line), lineEnd(line)))
  })
}

export const splitLine = (lines: LyricLine[], index: number, at: number) => lines.flatMap((line, i) => (
  i !== index || at < 1 || at >= line.w.length ? [line] : [build(line, line.w.slice(0, at)), build(line, line.w.slice(at))]
))

export const joinNext = (lines: LyricLine[], index: number) => {
  if (!lines[index + 1]) return lines
  return lines.flatMap((line, i) => (i === index ? [build(line, [...line.w, ...lines[i + 1].w])] : i === index + 1 ? [] : [line]))
}

export const addLine = (lines: LyricLine[], after: number, duration: number) => {
  const words = ['New', 'line']
  let next = lines
  let from = after >= 0 ? lineEnd(lines[after]) + 0.1 : 0.5
  const limit = lines[after + 1] ? lineStart(lines[after + 1]) - 0.1 : duration || from + 3
  if (limit - from < 0.5 && after >= 0) {
    // No pause to use, so the line before gives up its last third.
    const line = lines[after]
    const start = lineStart(line)
    const end = start + (lineEnd(line) - start) * 0.66
    next = lines.map((item, i) => (i === after ? build(item, spread(item.w.map((word) => word.w), start, end)) : item))
    from = end + 0.05
  }
  const line: LyricLine = { text: words.join(' '), w: spread(words, from, Math.max(from + 0.3, Math.min(limit, from + 2.5))) }
  return [...next.slice(0, after + 1), line, ...next.slice(after + 1)]
}

/* Slide one line between its neighbours, or carry every later line along. */
export const slideLine = (lines: LyricLine[], index: number, by: number, duration: number, ripple: boolean) => {
  const line = lines[index]
  const floor = index ? lineEnd(lines[index - 1]) + 0.02 : 0
  const last = ripple ? lines[lines.length - 1] : line
  const ceiling = ripple || !lines[index + 1] ? duration : lineStart(lines[index + 1]) - 0.02
  const least = Math.min(0, floor - lineStart(line))
  const most = Math.max(0, ceiling - lineEnd(last))
  const delta = Math.min(most, Math.max(least, by))
  return lines.map((item, i) => (i === index || (ripple && i > index) ? shiftLine(item, delta) : item))
}

/* Drop a line anywhere in the song. */
export const placeLine = (lines: LyricLine[], index: number, at: number, duration: number) => {
  const length = lineEnd(lines[index]) - lineStart(lines[index])
  const start = Math.max(0, Math.min(at, duration - length))
  const rest = lines.filter((_, i) => i !== index)
  const before = rest.filter((line) => lineStart(line) <= start).pop()
  const from = before ? Math.max(start, lineEnd(before) + 0.02) : start
  const after = rest.find((line) => lineStart(line) > start)
  const room = (after ? lineStart(after) - 0.02 : duration) - from
  const line = room >= length || room < 0.4
    ? shiftLine(lines[index], from - lineStart(lines[index]))
    : build(lines[index], spread(lines[index].w.map((word) => word.w), from, from + room))
  const next = sorted([...rest, line])
  const li = next.indexOf(line)
  if (room >= 0.4 || !after) return next
  // Squeezed in where there is no pause: later lines make way.
  const push = lineEnd(line) + 0.02 - lineStart(next[li + 1])
  return next.map((item, i) => (i > li && push > 0 ? shiftLine(item, push) : item))
}

export type WordEdge = 'move' | 'start' | 'end'

/* Neighbours give way at their edges, but the order never changes. */
export const dragWord = (lines: LyricLine[], [li, wi]: [number, number], edge: WordEdge, by: number, duration: number) => {
  const flat = lines.flatMap((line, l) => line.w.map((word, w) => ({ word, l, w })))
  const i = flat.findIndex((item) => item.l === li && item.w === wi)
  if (i < 0) return lines
  const word = flat[i].word
  const prev = flat[i - 1]?.word
  const next = flat[i + 1]?.word
  const floor = prev ? prev.fs + MIN : 0
  const ceiling = next ? next.fs - 0.01 : duration
  let { fs, fe } = word
  if (edge === 'end') fe = Math.min(ceiling, Math.max(fs + MIN, fe + by))
  else {
    const length = fe - fs
    fs = Math.min(edge === 'start' ? fe - MIN : ceiling - MIN, Math.max(floor, fs + by))
    if (edge === 'move') fe = Math.min(ceiling, fs + length)
  }
  return lines.map((line, l) => {
    const holdsPrev = i > 0 && flat[i - 1].l === l
    if (l !== li && !holdsPrev) return line
    return build(line, line.w.map((item) => {
      if (item === word) return { w: item.w, fs: r3(fs), fe: r3(fe) }
      if (item === prev && item.fe > fs) return { ...item, fe: r3(Math.max(item.fs + MIN / 2, fs - 0.01)) }
      return item
    }))
  })
}

/* Tap timing: this word starts now, and everything after it shifts along. */
export const tapWord = (lines: LyricLine[], index: number, time: number) => {
  let i = -1
  let delta = 0
  const flat = lines.flatMap((line) => line.w)
  delta = time - (flat[index]?.fs ?? time)
  return lines.map((line) => build(line, line.w.map((word) => {
    i += 1
    if (i === index - 1) return { ...word, fe: r3(Math.max(word.fs + MIN, Math.min(word.fe, time - 0.02), Math.min(time - 0.02, word.fs + 0.9))) }
    if (i === index) return { w: word.w, fs: r3(time), fe: r3(word.fe + delta) }
    if (i > index) return { ...word, fs: r3(word.fs + delta), fe: r3(word.fe + delta) }
    return word
  })))
}

/* Words worth a second look: the aligner was unsure, or there is a hole inside the line. */
export const needsCheck = (line: LyricLine, wi: number) => {
  const word = line.w[wi]
  if (word.q === undefined) return false
  return word.q < 0.3 || (wi > 0 && word.fs - line.w[wi - 1].fs > 4.5)
}
