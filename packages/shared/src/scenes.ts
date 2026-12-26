import { kenBurns, MIN_TITLE, shotMotions, type LyricLine, type ProjectDoc, type Shot } from './index.js'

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
export const autoScenes = (media: string[], lines: LyricLine[], duration: number): Shot[] => {
  if (!media.length || !duration) return []
  const cuts = lines.map((line) => line.w[0]?.fs - 0.15).filter((time) => time > 0)
  const pace = Math.max(7, Math.min(16, duration / media.length))
  const shots: Shot[] = []
  let at = 0
  let n = 0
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

/* The title used to be a scene of its own. Now it lies over the backgrounds, so an old title scene becomes the
   title's time, and an empty one gives its place to the next background. Films coded by AI may look for the scene. */
export const liftTitle = (doc: ProjectDoc): ProjectDoc => {
  const title = doc.shots.find((shot) => shot.kind === 'title')
  if (!title || (doc.filmSource || (doc.produced ? 'ai' : 'studio')) === 'ai') return doc
  const kept = doc.shots.length > 1 && !title.plate ? doc.shots.filter((shot) => shot !== title) : doc.shots
  return {
    ...doc,
    titleTime: doc.titleTime || (title.to - title.from >= MIN_TITLE ? { from: title.from, to: title.to } : null),
    shots: closeScenes(kept.map((shot) => ({ ...shot, kind: 'plate' as const })), doc.duration || kept[kept.length - 1].to),
  }
}
