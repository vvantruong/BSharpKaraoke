import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import type { Shot } from '@bsharp/shared'

const execFileAsync = promisify(execFile)

export const probeDuration = async (file: string) => {
  try {
    const { stdout } = await execFileAsync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file])
    return Number(stdout.trim()) || 0
  } catch {
    return 0
  }
}

export const buildShots = (duration: number, plates: { id: string }[]): Shot[] => {
  const length = duration > 0 ? duration : 30
  const titleEnd = Math.min(8, length * 0.12)
  const shots: Shot[] = [{
    id: 'title',
    from: 0,
    to: titleEnd,
    kind: 'title',
    kb: [1.04, 0.5, 0.5, 1.1, 0.5, 0.5],
    trans: 'fade',
    fade: 0.8,
    label: 'Title',
  }]
  const media = plates.length ? plates : [{ id: '' }]
  const remain = Math.max(1, length - titleEnd)
  media.forEach((plate, index) => {
    shots.push({
      id: `shot-${index + 1}`,
      from: titleEnd + (remain * index) / media.length,
      to: titleEnd + (remain * (index + 1)) / media.length,
      kind: 'plate',
      plate: plate.id,
      kb: [1.04, 0.48, 0.5, 1.12, 0.52, 0.48],
      trans: 'fade',
      fade: 0.6,
      label: `Shot ${index + 1}`,
    })
  })
  return shots
}

/* Keep the edit when the song changes length: cuts stay put, the last picture fills the rest. */
export const fitShots = (shots: Shot[], duration: number): Shot[] => {
  const kept = shots.filter((shot) => shot.from < duration - 0.5)
  return kept.map((shot, index) => ({ ...shot, to: index === kept.length - 1 ? duration : shot.to }))
}
