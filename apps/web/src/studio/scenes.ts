import { kenBurns, shotMotions, type LyricLine, type Shot } from '@bsharp/shared'

/* The background track is one unbroken row of scenes, so the film is never empty. */

const MIN = 0.5
const r2 = (value: number) => Math.round(value * 100) / 100
const newId = () => `scene-${Math.random().toString(36).slice(2, 10)}`

const close = (shots: Shot[], duration: number) => shots.map((shot, i) => ({
  ...shot,
  from: i ? r2(shot.from) : 0,
  to: r2(i === shots.length - 1 ? duration : shots[i + 1].from),
}))

const inOrder = (shots: Shot[], duration: number) => {
  let at = 0
  return close(shots.map((shot) => {
    const from = at
    at += shot.to - shot.from
    return { ...shot, from }
  }), duration)
}

export const makeScene = (plate: string, from: number, to: number, n = 0): Shot => {
  const motion = shotMotions[n % 4].id
  return { id: newId(), from: r2(from), to: r2(to), kind: 'plate', plate, motion, focus: [0.5, 0.5], kb: kenBurns(motion, [0.5, 0.5]), trans: 'dissolve', fade: 0.8, label: 'Scene' }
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

/* Move the cut between two scenes. */
export const moveCut = (shots: Shot[], index: number, time: number, duration: number) => {
  if (index < 1 || !shots[index]) return shots
  const from = Math.min(shots[index].to - MIN, Math.max(shots[index - 1].from + MIN, time))
  return close(shots.map((shot, i) => (i === index ? { ...shot, from } : shot)), duration)
}

export const moveScene = (shots: Shot[], from: number, to: number, duration: number) => {
  if (from === to) return shots
  const next = [...shots]
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved)
  return inOrder(next, duration)
}

export const splitScene = (shots: Shot[], time: number, duration: number) => {
  const i = sceneAt(shots, time)
  const shot = shots[i]
  if (!shot || time - shot.from < MIN || shot.to - time < MIN) return null
  const second: Shot = { ...shot, id: newId(), from: r2(time), kind: 'plate', trans: 'cut' }
  return { shots: close([...shots.slice(0, i + 1), second, ...shots.slice(i + 1)], duration), id: second.id }
}

export const removeScene = (shots: Shot[], id: string, duration: number) => (
  shots.length < 2 ? shots : close(shots.filter((shot) => shot.id !== id), duration)
)

/* Share the media across the song, cutting where a lyric line begins. */
export const autoScenes = (media: string[], lines: LyricLine[], duration: number, title: Shot | undefined): Shot[] => {
  if (!media.length || !duration) return []
  const cuts = lines.map((line) => line.w[0]?.fs - 0.15).filter((time) => time > 0)
  const start = title ? Math.min(title.to, duration * 0.3) : 0
  const pace = Math.max(7, Math.min(16, (duration - start) / media.length))
  const shots: Shot[] = title ? [{ ...title, from: 0, to: start, plate: media[0] }] : []
  let at = start
  let n = title && media.length > 1 ? 1 : 0
  while (at < duration - MIN) {
    const ideal = at + pace
    const near = cuts.filter((time) => Math.abs(time - ideal) < pace * 0.4 && time > at + 3)
      .sort((a, b) => Math.abs(a - ideal) - Math.abs(b - ideal))[0]
    let to = near ?? ideal
    if (duration - to < 4) to = duration
    shots.push(makeScene(media[n % media.length], at, to, n))
    at = to
    n += 1
  }
  return close(shots, duration)
}
