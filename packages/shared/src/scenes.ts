import { kenBurns, shotMotions, type LyricLine, type Shot } from './index.js'

/* Scene helpers the studio and the agent service both use. */

export const MIN_SCENE = 0.5
export const r2 = (value: number) => Math.round(value * 100) / 100
export const newSceneId = () => `scene-${Math.random().toString(36).slice(2, 10)}`

export const closeScenes = (shots: Shot[], duration: number) => shots.map((shot, i) => ({
  ...shot,
  from: i ? r2(shot.from) : 0,
  to: r2(i === shots.length - 1 ? duration : shots[i + 1].from),
}))

export const makeScene = (plate: string, from: number, to: number, n = 0): Shot => {
  const motion = shotMotions[n % 4].id
  return { id: newSceneId(), from: r2(from), to: r2(to), kind: 'plate', plate, motion, focus: [0.5, 0.5], kb: kenBurns(motion, [0.5, 0.5]), trans: 'dissolve', fade: 0.8, label: 'Scene' }
}

/* Share the media across the song, cutting where a lyric line begins. */
export const autoScenes = (media: string[], lines: LyricLine[], duration: number, title: Shot | undefined): Shot[] => {
  if (!media.length || !duration) return []
  const cuts = lines.map((line) => line.w[0]?.fs - 0.15).filter((time) => time > 0)
  const start = title ? Math.min(title.to, duration * 0.3) : 0
  const pace = Math.max(7, Math.min(16, (duration - start) / media.length))
  const shots: Shot[] = title ? [{ ...title, from: 0, to: start, plate: media[0] }] : []
  let at = start
  let n = title && media.length > 1 ? 1 : 0
  while (at < duration - MIN_SCENE) {
    const ideal = at + pace
    const near = cuts.filter((time) => Math.abs(time - ideal) < pace * 0.4 && time > at + 3)
      .sort((a, b) => Math.abs(a - ideal) - Math.abs(b - ideal))[0]
    let to = near ?? ideal
    if (duration - to < 4) to = duration
    shots.push(makeScene(media[n % media.length], at, to, n))
    at = to
    n += 1
  }
  return closeScenes(shots, duration)
}
