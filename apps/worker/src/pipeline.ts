import fs from 'node:fs/promises'
import path from 'node:path'
import { and, eq } from 'drizzle-orm'
import type { ProjectDoc, Shot } from '@bsharp/shared'
import { assets, jobs, lyricDocs, projects } from '../../api/src/db/schema.js'
import { compileProject } from '../../api/src/lib/compile.js'
import { newId } from '../../api/src/lib/ids.js'
import { alignLyricsToWords, draftTimings, linesFromHeardWords, lyricsToText, parseLyricText, type TimedWord } from '../../api/src/lib/lyrics.js'
import { projectDir, readProjectDoc, writeProjectDoc } from '../../api/src/lib/project-fs.js'
import { buildShots } from '../../api/src/lib/timeline.js'
import { demucsCli, ensureWhisperModel, probeDuration, run } from './tools.js'

type Db = {
  select: any
  update: any
  insert: any
  delete: any
}

type JobRow = { id: string; projectId: string }

const setProgress = async (db: Db, jobId: string, progress: number) => {
  await db.update(jobs).set({ progress, updatedAt: new Date() }).where(eq(jobs.id, jobId))
}

const loadProject = async (db: Db, projectId: string) => {
  const [project] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1)
  if (!project) throw new Error('Project missing')
  return project as typeof projects.$inferSelect
}

const originalSongPath = async (db: Db, project: typeof projects.$inferSelect, doc: ProjectDoc) => {
  const dir = projectDir(project.ownerId, project.id)
  if (doc.originalAudio) return path.join(dir, doc.originalAudio)
  const media = await db.select().from(assets).where(eq(assets.projectId, project.id))
  const audio = media.find((item: { kind: string }) => item.kind === 'audio')
  if (!audio) throw new Error('Upload a full song first')
  return path.join(dir, audio.relPath)
}

const saveLyrics = async (db: Db, project: typeof projects.$inferSelect, doc: ProjectDoc, source: string) => {
  const dir = projectDir(project.ownerId, project.id)
  await writeProjectDoc(project.ownerId, project.id, doc)
  await fs.writeFile(path.join(dir, 'lyrics/source.txt'), lyricsToText(doc.lyrics))
  await db.update(lyricDocs).set({ source, lines: doc.lyrics, updatedAt: new Date() }).where(eq(lyricDocs.projectId, project.id))
}

const stampToSeconds = (stamp: string) => {
  const [hours, minutes, rest] = stamp.split(':')
  return Number(hours) * 3600 + Number(minutes) * 60 + Number(rest)
}

const speechOffset = async (wav: string) => {
  const output = await run('ffmpeg', ['-i', wav, '-af', 'silencedetect=noise=-35dB:d=0.4', '-f', 'null', '-'])
  const start = output.match(/silence_start: 0(?:\.0+)?/)
  const end = output.match(/silence_end: ([0-9.]+)/)
  if (start && end) return Number(end[1]) || 0
  return 0
}

const parseWhisperStdout = (raw: string, offset = 0): TimedWord[] => {
  const words: TimedWord[] = []
  for (const line of raw.split(/\r?\n/)) {
    const match = line.match(/^\[(\d{2}:\d{2}:\d{2}\.\d+)\s+-->\s+(\d{2}:\d{2}:\d{2}\.\d+)\]\s+(.*)$/)
    if (!match) continue
    const text = match[3].trim()
    if (!text || /^\[.*\]$/.test(text) || /subscribe|ghiền mì|video hấp dẫn|bỏ lỡ những video/i.test(text)) continue
    const from = stampToSeconds(match[1]) + offset
    const to = stampToSeconds(match[2]) + offset
    const parts = text.split(/\s+/).filter(Boolean)
    const span = Math.max(0.08, (to - from) / Math.max(1, parts.length))
    parts.forEach((w, index) => {
      words.push({
        w,
        fs: Number((from + index * span).toFixed(3)),
        fe: Number((from + (index + 1) * span - 0.02).toFixed(3)),
      })
    })
  }
  return words
}

export const runSeparate = async (db: Db, job: JobRow) => {
  const project = await loadProject(db, job.projectId)
  const dir = projectDir(project.ownerId, project.id)
  const doc = await readProjectDoc(project.ownerId, project.id)
  const source = await originalSongPath(db, project, doc)
  const work = path.join(dir, 'assets/stems')
  await fs.mkdir(work, { recursive: true })
  const wav = path.join(work, 'source.wav')
  await setProgress(db, job.id, 0.05)
  await run('ffmpeg', ['-y', '-i', source, '-ar', '44100', '-ac', '2', wav])
  await setProgress(db, job.id, 0.1)
  await run(process.execPath, [demucsCli(), wav, '-o', work], (line) => {
    const match = line.match(/^(\d+)\/(\d+)$/)
    if (!match) return
    const ratio = Number(match[1]) / Math.max(1, Number(match[2]))
    setProgress(db, job.id, 0.1 + ratio * 0.7).catch(() => undefined)
  })
  const separated = path.join(work, 'source')
  const vocalWav = path.join(separated, 'vocals.wav')
  const instrumentalWav = path.join(work, 'instrumental.wav')
  await run('ffmpeg', [
    '-y',
    '-i', path.join(separated, 'drums.wav'),
    '-i', path.join(separated, 'bass.wav'),
    '-i', path.join(separated, 'other.wav'),
    '-filter_complex', 'amix=inputs=3:duration=longest:dropout_transition=0',
    '-ac', '2',
    instrumentalWav,
  ])
  const vocalRel = 'assets/stems/vocals.mp3'
  const instrumentalRel = 'assets/stems/instrumental.mp3'
  await run('ffmpeg', ['-y', '-i', vocalWav, '-codec:a', 'libmp3lame', '-q:a', '2', path.join(dir, vocalRel)])
  await run('ffmpeg', ['-y', '-i', instrumentalWav, '-codec:a', 'libmp3lame', '-q:a', '2', path.join(dir, instrumentalRel)])
  await db.delete(assets).where(and(eq(assets.projectId, project.id), eq(assets.kind, 'stem')))
  for (const stem of [
    { relPath: vocalRel, originalName: 'Vocals' },
    { relPath: instrumentalRel, originalName: 'Instrumental' },
  ]) {
    const stat = await fs.stat(path.join(dir, stem.relPath))
    await db.insert(assets).values({
      id: newId(),
      projectId: project.id,
      kind: 'stem',
      relPath: stem.relPath,
      mime: 'audio/mpeg',
      bytes: stat.size,
      originalName: stem.originalName,
    })
  }
  doc.originalAudio = doc.originalAudio || doc.audio
  doc.vocalStem = vocalRel
  doc.instrumentalStem = instrumentalRel
  doc.audio = instrumentalRel
  doc.duration = (await probeDuration(path.join(dir, instrumentalRel))) || doc.duration
  await writeProjectDoc(project.ownerId, project.id, doc)
  await compileProject(project.ownerId, project.id)
}

const transcribeVocal = async (db: Db, job: JobRow, project: typeof projects.$inferSelect, doc: ProjectDoc) => {
  const dir = projectDir(project.ownerId, project.id)
  const vocal = doc.vocalStem ? path.join(dir, doc.vocalStem) : await originalSongPath(db, project, doc)
  const wav = path.join(dir, 'lyrics/vocal-16k.wav')
  await fs.mkdir(path.join(dir, 'lyrics'), { recursive: true })
  await run('ffmpeg', ['-y', '-i', vocal, '-ar', '16000', '-ac', '1', wav])
  const offset = await speechOffset(wav)
  const trimmed = path.join(dir, 'lyrics/vocal-trim.wav')
  if (offset > 0.2) await run('ffmpeg', ['-y', '-ss', String(offset), '-i', wav, trimmed])
  const model = await ensureWhisperModel()
  const outBase = path.join(dir, 'lyrics/whisper')
  const language = doc.language && doc.language !== 'auto' ? doc.language : 'auto'
  await setProgress(db, job.id, 0.2)
  const raw = await run('whisper-cli', [
    '-m', model,
    '-f', offset > 0.2 ? trimmed : wav,
    '-l', language,
    '-np',
  ])
  await fs.writeFile(`${outBase}.txt`, raw)
  const heard = parseWhisperStdout(raw, offset > 0.2 ? offset : 0)
  await fs.writeFile(path.join(dir, 'lyrics/heard.json'), JSON.stringify(heard, null, 2))
  return heard
}

export const runTranscribe = async (db: Db, job: JobRow) => {
  const project = await loadProject(db, job.projectId)
  const doc = await readProjectDoc(project.ownerId, project.id)
  const heard = await transcribeVocal(db, job, project, doc)
  doc.lyrics = linesFromHeardWords(heard)
  if (!doc.lyrics.length) throw new Error('No lyrics were heard on the vocal stem')
  await saveLyrics(db, project, doc, 'generated')
  await compileProject(project.ownerId, project.id)
}

export const runAlign = async (db: Db, job: JobRow) => {
  const project = await loadProject(db, job.projectId)
  const dir = projectDir(project.ownerId, project.id)
  const doc = await readProjectDoc(project.ownerId, project.id)
  if (!doc.lyrics.length) {
    try {
      const text = await fs.readFile(path.join(dir, 'lyrics/source.txt'), 'utf8')
      doc.lyrics = draftTimings(parseLyricText(text), doc.duration || 180)
    } catch {
      throw new Error('Add lyrics before aligning')
    }
  }
  let heard: TimedWord[] = []
  try {
    heard = JSON.parse(await fs.readFile(path.join(dir, 'lyrics/heard.json'), 'utf8')) as TimedWord[]
  } catch {
    heard = await transcribeVocal(db, job, project, doc)
  }
  doc.lyrics = alignLyricsToWords(doc.lyrics, heard, doc.duration || 180)
  await saveLyrics(db, project, doc, 'aligned')
  await compileProject(project.ownerId, project.id)
}

const keepAssignedShots = (current: Shot[], duration: number, plates: { id: string }[]) => {
  if (current.some((shot) => shot.plate)) {
    return current.map((shot, index, list) => (
      index === list.length - 1 ? { ...shot, to: duration || shot.to } : shot
    ))
  }
  return buildShots(duration, plates)
}

export const runBuild = async (db: Db, job: JobRow) => {
  const project = await loadProject(db, job.projectId)
  const dir = projectDir(project.ownerId, project.id)
  const doc = await readProjectDoc(project.ownerId, project.id)
  const media = await db.select().from(assets).where(eq(assets.projectId, project.id))
  if (doc.instrumentalStem) doc.audio = doc.instrumentalStem
  else if (doc.originalAudio) doc.audio = doc.originalAudio
  if (doc.audio) {
    doc.duration = (await probeDuration(path.join(dir, doc.audio))) || doc.duration
    await db.update(projects).set({ durationMs: Math.round(doc.duration * 1000), updatedAt: new Date() }).where(eq(projects.id, project.id))
  }
  const plates = media.filter((item: { kind: string }) => item.kind === 'still' || item.kind === 'clip')
  doc.shots = keepAssignedShots(doc.shots, doc.duration, plates)
  await setProgress(db, job.id, 0.2)
  if (!doc.lyrics.length) {
    if (doc.vocalStem || doc.originalAudio || doc.audio) {
      const heard = await transcribeVocal(db, job, project, doc)
      doc.lyrics = linesFromHeardWords(heard)
    }
  } else if (doc.vocalStem) {
    let heard: TimedWord[] = []
    try {
      heard = JSON.parse(await fs.readFile(path.join(dir, 'lyrics/heard.json'), 'utf8')) as TimedWord[]
    } catch {
      heard = await transcribeVocal(db, job, project, doc)
    }
    doc.lyrics = alignLyricsToWords(doc.lyrics, heard, doc.duration || 180)
  }
  if (doc.lyrics.length) await saveLyrics(db, project, doc, doc.vocalStem ? 'aligned' : 'edited')
  else await writeProjectDoc(project.ownerId, project.id, doc)
  await compileProject(project.ownerId, project.id)
}

export const runExport = async (db: Db, job: JobRow) => {
  const project = await loadProject(db, job.projectId)
  await compileProject(project.ownerId, project.id)
  const dir = projectDir(project.ownerId, project.id)
  const doc = await readProjectDoc(project.ownerId, project.id)
  const playback = doc.instrumentalStem || doc.audio
  const out = path.join(dir, 'exports', `${job.id}.mp4`)
  const frames = Math.max(1, Math.round(doc.duration * doc.fps))
  const { chromium } = await import('playwright')
  const browser = await chromium.launch({ headless: true })
  const page = await browser.newPage({ viewport: { width: doc.width, height: doc.height } })
  const htmlPath = path.join(dir, 'karaoke.html')
  await page.goto(`file://${htmlPath}?export=1`)
  await page.waitForFunction(() => (window as unknown as { __MOTION?: { isReady?: boolean } }).__MOTION?.isReady)
  const frameDir = path.join(dir, 'exports', job.id)
  await fs.mkdir(frameDir, { recursive: true })
  for (let i = 0; i < frames; i += 1) {
    await page.evaluate(async (index) => {
      await (window as unknown as { __MOTION: { renderFrame: (n: number) => Promise<boolean> } }).__MOTION.renderFrame(index)
    }, i)
    await page.locator('#film').screenshot({ path: path.join(frameDir, `${String(i).padStart(6, '0')}.jpg`), type: 'jpeg', quality: 90 })
    if (i % 12 === 0) await setProgress(db, job.id, i / frames)
  }
  await browser.close()
  await run('ffmpeg', [
    '-y', '-framerate', String(doc.fps), '-i', path.join(frameDir, '%06d.jpg'),
    '-i', path.join(dir, playback), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', out,
  ])
  await db.update(jobs).set({ resultPath: `exports/${job.id}.mp4` }).where(eq(jobs.id, job.id))
}
