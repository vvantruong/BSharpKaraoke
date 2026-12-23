import { closeScenes as close, kenBurns, MIN_SCENE as MIN, newSceneId as newId, r2, type Shot } from '@bsharp/shared'

export { autoScenes, makeScene } from '@bsharp/shared'

/* The background track is one unbroken row of scenes, so the film is never empty. */

const inOrder = (shots: Shot[], duration: number) => {
  let at = 0
  return close(shots.map((shot) => {
    const from = at
    at += shot.to - shot.from
    return { ...shot, from }
  }), duration)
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
