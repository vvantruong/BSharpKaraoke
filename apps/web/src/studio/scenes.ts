import { closeScenes as close, kenBurns, makeScene, MIN_SCENE as MIN, newSceneId as newId, r2, type Shot } from '@bsharp/shared'

export { autoScenes, makeScene } from '@bsharp/shared'

/* The background track is one unbroken row of scenes, so the film always has something to draw.
   A stretch without a picture is a scene with an empty plate. */

/** Shorter gaps than this are closed. */
const CLOSED = 0.05

/* Rebuild the row from the pictures, with empty scenes wherever they leave room. */
const fillGaps = (pictures: Shot[], old: Shot[], duration: number) => {
  const spare = old.filter((shot) => !shot.plate)
  const row: Shot[] = []
  let at = 0
  const gap = (to: number) => {
    if (to - at > CLOSED) row.push({ ...(spare.shift() || makeScene('', at, to)), from: at })
  }
  pictures.forEach((shot) => {
    gap(shot.from)
    row.push(shot.from - at > CLOSED ? shot : { ...shot, from: at })
    at = shot.to
  })
  gap(duration)
  return close(row, duration)
}

export const sceneAt = (shots: Shot[], time: number) => {
  let found = 0
  shots.forEach((shot, i) => { if (shot.from <= time) found = i })
  return found
}

export const patchScene = (shots: Shot[], id: string, patch: Partial<Shot>) => shots.map((shot) => {
  if (shot.id !== id) return shot
  const next = { ...shot, ...patch }
  if (patch.motion || patch.focus) next.kb = kenBurns(next.motion || 'zoom-in', next.focus || [0.5, 0.5])
  return next
})

export type StripEdge = 'start' | 'end' | 'move'

/* Change when one picture starts or ends. Pulling it in leaves an empty stretch. Pulling it out fills empty
   space first and then covers the picture next to it, down to that one's shortest length. */
const resize = (shots: Shot[], id: string, edge: 'start' | 'end', time: number, duration: number) => {
  const pictures = shots.filter((shot) => shot.plate)
  const i = pictures.findIndex((shot) => shot.id === id)
  const shot = pictures[i]
  if (!shot) return shots
  const [before, after] = [pictures[i - 1], pictures[i + 1]]
  if (edge === 'start') {
    const from = r2(Math.min(shot.to - MIN, Math.max(before ? before.from + MIN : 0, time)))
    pictures[i] = { ...shot, from }
    if (before) pictures[i - 1] = { ...before, to: Math.min(before.to, from) }
  } else {
    const to = r2(Math.max(shot.from + MIN, Math.min(after ? after.to - MIN : duration, time)))
    pictures[i] = { ...shot, to }
    if (after) pictures[i + 1] = { ...after, from: Math.max(after.from, to) }
  }
  return fillGaps(pictures, shots, duration)
}

/* Move one picture and keep every length. The others stay where they are, unless the picture is dragged past the
   middle of one. Then it takes the place on the other side, and its neighbours move over only if it does not fit. */
const slide = (shots: Shot[], id: string, start: number, duration: number) => {
  const pictures = shots.filter((shot) => shot.plate)
  const at = pictures.findIndex((shot) => shot.id === id)
  const shot = pictures[at]
  if (!shot) return shots
  const size = (item: Shot) => item.to - item.from
  const middle = (item: Shot) => (item.from + item.to) / 2
  const length = size(shot)
  const passed = (item: Shot, i: number) => (i < at ? start >= middle(item) : start + length > middle(item))
  const others = pictures.filter((item) => item !== shot)
  const left = others.filter((item) => passed(item, pictures.indexOf(item)))
  const right = others.filter((item) => !left.includes(item))
  const total = (list: Shot[]) => list.reduce((sum, item) => sum + size(item), 0)
  const clamp = (value: number, a: number, b: number) => Math.min(Math.max(a, b), Math.max(Math.min(a, b), value))
  const free = clamp(start, left[left.length - 1]?.to ?? 0, (right[0]?.from ?? duration) - length)
  const from = r2(Math.max(total(left), Math.min(duration - length - total(right), free)))
  let edge = from
  for (let i = left.length - 1; i >= 0; i -= 1) {
    const to = Math.min(left[i].to, edge)
    left[i] = { ...left[i], from: to - size(left[i]), to }
    edge = left[i].from
  }
  edge = from + length
  right.forEach((item, i) => {
    const begin = Math.max(item.from, edge)
    right[i] = { ...item, from: begin, to: begin + size(item) }
    edge = right[i].to
  })
  return fillGaps([...left, { ...shot, from, to: from + length }, ...right], shots, duration)
}

/** Drag a picture or one of its ends so that it starts, or that end lies, at this time. */
export const dragStrip = (shots: Shot[], id: string, edge: StripEdge, time: number, duration: number) => (
  edge === 'move' ? slide(shots, id, time, duration) : resize(shots, id, edge, time, duration)
)

/** Its number among the pictures, or nothing for an empty stretch. */
export const sceneNumber = (shots: Shot[], shot: Shot) => (shot.plate ? shots.filter((item) => item.plate).indexOf(shot) + 1 : 0)

export const splitScene = (shots: Shot[], time: number, duration: number) => {
  const i = sceneAt(shots, time)
  const shot = shots[i]
  if (!shot || time - shot.from < MIN || shot.to - time < MIN) return null
  const second: Shot = { ...shot, id: newId(), from: r2(time), kind: 'plate', trans: 'cut' }
  return { shots: close([...shots.slice(0, i + 1), second, ...shots.slice(i + 1)], duration), id: second.id }
}

export const removeScene = (shots: Shot[], id: string, duration: number) => {
  if (shots.length < 2) return shots
  const kept = close(shots.filter((shot) => shot.id !== id), duration)
  // Two empty stretches that now meet become one.
  return close(kept.filter((shot, i) => shot.plate || !i || kept[i - 1].plate), duration)
}
