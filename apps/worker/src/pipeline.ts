import { once } from 'node:events'
import fs from 'node:fs/promises'
import path from 'node:path'
import { and, desc, eq } from 'drizzle-orm'
import { spawn } from 'node:child_process'
import type { LyricLine, ProjectDoc, Shot } from '@bsharp/shared'
import { assets, jobs, lyricDocs, projects } from '../../api/src/db/schema.js'
import { compileProject, compileVersion } from '../../api/src/lib/compile.js'
import { newId } from '../../api/src/lib/ids.js'
import { alignLyricsToWords, draftTimings, linesFromHeardWords, lyricsToText, phraseLines, type TimedWord } from '../../api/src/lib/lyrics.js'
import { projectDir, readProjectDoc, writeProjectDoc } from '../../api/src/lib/project-fs.js'
import { buildShots, fitShots } from '../../api/src/lib/timeline.js'
import { demucsCli, ensureWhisperModel, hasAligner, probeDuration, run, runAligner } from './tools.js'

type Db = {
  select: any
  update: any
  insert: any
  delete: any
}

type JobRow = { id: string; projectId: string; params?: unknown }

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
  await fs.rm(path.join(dir, 'lyrics/heard.json'), { force: true })
  // The studio may have saved edits while this ran, so start from the current project.
  const latest = await readProjectDoc(project.ownerId, project.id)
  latest.originalAudio = latest.originalAudio || latest.audio
  latest.vocalStem = vocalRel
  latest.instrumentalStem = instrumentalRel
  latest.audio = instrumentalRel
  latest.duration = (await probeDuration(path.join(dir, instrumentalRel))) || latest.duration
  latest.shots = fitShots(latest.shots, latest.duration)
  await writeProjectDoc(project.ownerId, project.id, latest)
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

const vocalPath = async (db: Db, project: typeof projects.$inferSelect, doc: ProjectDoc) => {
  const dir = projectDir(project.ownerId, project.id)
  return doc.vocalStem ? path.join(dir, doc.vocalStem) : originalSongPath(db, project, doc)
}

/* Match known words to the vocal. MMS forced alignment when installed, Whisper guesses otherwise. */
const syncLines = async (db: Db, job: JobRow, project: typeof projects.$inferSelect, doc: ProjectDoc, lines: LyricLine[], from: number) => {
  if (hasAligner()) {
    const result = await runAligner<{ lines: { fs: number; fe: number; score: number }[][] }>('align.py', {
      audio: await vocalPath(db, project, doc),
      lines: lines.map((line) => line.w.map((word) => word.w)),
    }, (value) => { setProgress(db, job.id, from + value * (0.97 - from)).catch(() => undefined) })
    return lines.map((line, li) => ({
      ...line,
      w: line.w.map((word, wi) => {
        const { fs: start, fe: end, score } = result.lines[li][wi]
        return { w: word.w, fs: start, fe: end, q: score }
      }),
    }))
  }
  let heard: TimedWord[] = []
  const cache = path.join(projectDir(project.ownerId, project.id), 'lyrics/heard.json')
  try {
    heard = JSON.parse(await fs.readFile(cache, 'utf8')) as TimedWord[]
  } catch {
    heard = await transcribeVocal(db, job, project, doc)
  }
  return alignLyricsToWords(lines, heard, doc.duration || 180)
}

const storeLyrics = async (db: Db, project: typeof projects.$inferSelect, lyrics: LyricLine[], source: string) => {
  const latest = await readProjectDoc(project.ownerId, project.id)
  latest.lyrics = lyrics
  await saveLyrics(db, project, latest, source)
  await compileProject(project.ownerId, project.id)
}

/* Listen to the vocal and write the words down, then sync them. */
export const runTranscribe = async (db: Db, job: JobRow) => {
  const project = await loadProject(db, job.projectId)
  const doc = await readProjectDoc(project.ownerId, project.id)
  let lines: LyricLine[] = []
  if (hasAligner()) {
    const result = await runAligner<{ words: string[] }>('transcribe.py', {
      audio: await vocalPath(db, project, doc),
      language: doc.language,
    }, (value) => { setProgress(db, job.id, value * 0.8).catch(() => undefined) })
    if (result.words.length) {
      const whole = { text: result.words.join(' '), w: result.words.map((w) => ({ w, fs: 0, fe: 0 })) }
      lines = phraseLines((await syncLines(db, job, project, doc, [whole], 0.8)).flatMap((line) => line.w))
    }
  } else {
    lines = linesFromHeardWords(await transcribeVocal(db, job, project, doc))
  }
  if (!lines.length) throw new Error('No singing was heard on the vocal stem')
  await storeLyrics(db, project, lines, 'generated')
}

export const runAlign = async (db: Db, job: JobRow) => {
  const project = await loadProject(db, job.projectId)
  const doc = await readProjectDoc(project.ownerId, project.id)
  if (!doc.lyrics.length) throw new Error('Add lyrics before syncing')
  await storeLyrics(db, project, await syncLines(db, job, project, doc, doc.lyrics, 0), 'aligned')
}

/* A pasted lyric sheet: the AI tidies it when asked, then every word is matched to the vocal. */
export const runParse = async (db: Db, job: JobRow, clean: (sheet: string) => Promise<{ text: string; chorus: boolean }[]>) => {
  const project = await loadProject(db, job.projectId)
  const dir = projectDir(project.ownerId, project.id)
  const doc = await readProjectDoc(project.ownerId, project.id)
  const { ai } = JSON.parse(await fs.readFile(path.join(dir, 'lyrics/parse.json'), 'utf8')) as { ai: boolean }
  let lines = doc.lyrics
  if (ai) {
    const cleaned = await clean(await fs.readFile(path.join(dir, 'lyrics/raw.txt'), 'utf8'))
    lines = draftTimings(cleaned.map((line) => line.text), doc.duration || 180).map((line, index) => ({ ...line, chorus: cleaned[index].chorus }))
    await storeLyrics(db, project, lines, 'parsed')
    await setProgress(db, job.id, 0.5)
  }
  if (doc.vocalStem) await storeLyrics(db, project, await syncLines(db, job, project, doc, lines, ai ? 0.5 : 0), 'aligned')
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

const EXPORT_BROWSER = ['--allow-file-access-from-files']

/* Playwright's own Chromium when it is installed, otherwise the Chrome or Edge already on this computer. */
const launchBrowser = async () => {
  const { chromium } = await import('playwright')
  for (const channel of [undefined, 'chrome', 'msedge']) {
    try {
      return await chromium.launch({ headless: true, args: EXPORT_BROWSER, channel })
    } catch (error) {
      if (!/Executable doesn't exist|is not found at|distribution/i.test(String(error))) throw error
    }
  }
  throw new Error('Export needs a browser. Install Google Chrome, or run: npx playwright install chromium')
}

/* Playwright's Chromium cannot decode MP4, so clips become VP8 with every frame seekable. Kept for the next export. */
const prepareClips = async (dir: string, clips: { id: string; relPath: string }[]) => {
  const proxies: Record<string, string> = {}
  for (const clip of clips) {
    const rel = `${clip.relPath}.export.webm`
    const target = path.join(dir, rel)
    const ready = await fs.stat(target).then(() => true, () => false)
    if (!ready) {
      const partial = `${target}.part.webm`
      await run('ffmpeg', [
        '-y', '-i', path.join(dir, clip.relPath), '-an',
        '-vf', "scale='min(1920,iw)':-2", '-c:v', 'libvpx', '-b:v', '10M', '-g', '8', '-deadline', 'realtime', '-cpu-used', '6', partial,
      ])
      await fs.rename(partial, target)
    }
    proxies[clip.id] = rel
  }
  return proxies
}

export const openFilm = async (projectId: string, db: Db, dir: string, file = 'karaoke.html') => {
  const media = await db.select().from(assets).where(eq(assets.projectId, projectId)) as (typeof assets.$inferSelect)[]
  const proxies = await prepareClips(dir, media.filter((item) => item.kind === 'clip'))
  const browser = await launchBrowser()
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
    await page.addInitScript((value) => { Object.assign(window, { CLIP_PROXIES: value }) }, proxies)
    await page.goto(`file://${path.join(dir, file)}?export=1`)
    await page.waitForFunction(() => (window as unknown as { __MOTION?: { isReady?: boolean } }).__MOTION?.isReady, null, { timeout: 60000 })
    return { browser, page }
  } catch (error) {
    await browser.close()
    throw error
  }
}

/* The film to draw: the master, or one version laid over it. */
const compileFor = async (project: typeof projects.$inferSelect, job: JobRow) => {
  const { versionId } = (job.params || {}) as { versionId?: string }
  if (versionId) return compileVersion(project.ownerId, project.id, versionId)
  await compileProject(project.ownerId, project.id)
  return { doc: await readProjectDoc(project.ownerId, project.id), page: 'karaoke.html' }
}

export const runExport = async (db: Db, job: JobRow) => {
  const project = await loadProject(db, job.projectId)
  const { doc, page: file } = await compileFor(project, job)
  const dir = projectDir(project.ownerId, project.id)
  if (!doc.audio) throw new Error('Add a backing track first')
  const rel = `exports/${job.id}.mp4`
  const partial = path.join(dir, 'exports', `${job.id}.part.mp4`)
  const frames = Math.max(1, Math.round(doc.duration * doc.fps))
  const { browser, page } = await openFilm(project.id, db, dir, file)
  const encoder = spawn('ffmpeg', [
    '-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(doc.fps), '-i', '-',
    '-i', path.join(dir, doc.audio), '-map', '0:v', '-map', '1:a',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '256k', '-t', String(doc.duration), '-movflags', '+faststart', partial,
  ], { stdio: ['pipe', 'ignore', 'pipe'] })
  let complaint = ''
  encoder.stderr.on('data', (chunk) => { complaint += chunk })
  encoder.stdin.on('error', () => undefined)
  const finished = new Promise<number | null>((resolve, reject) => { encoder.on('close', resolve); encoder.on('error', reject) })
  try {
    for (let i = 0; i < frames; i += 1) {
      const frame = await page.evaluate(async (index) => {
        await (window as unknown as { __MOTION: { renderFrame: (n: number) => Promise<boolean> } }).__MOTION.renderFrame(index)
        return (document.getElementById('film') as HTMLCanvasElement).toDataURL('image/jpeg', 0.93).slice(23)
      }, i)
      if (encoder.exitCode !== null) break
      if (!encoder.stdin.write(Buffer.from(frame, 'base64'))) await Promise.race([once(encoder.stdin, 'drain'), finished]).catch(() => undefined)
      if (i % 24 === 0) {
        const [current] = await db.select({ status: jobs.status }).from(jobs).where(eq(jobs.id, job.id)).limit(1)
        if (current?.status === 'cancelled') {
          encoder.kill('SIGKILL')
          await finished.catch(() => null)
          await fs.rm(partial, { force: true })
          return
        }
        await setProgress(db, job.id, (i / frames) * 0.98)
      }
    }
    encoder.stdin.end()
    if (await finished !== 0) throw new Error(complaint.trim().split('\n').pop() || 'The video encoder stopped')
    await fs.rename(partial, path.join(dir, rel))
    await db.update(jobs).set({ resultPath: rel }).where(eq(jobs.id, job.id))
  } finally {
    await browser.close()
  }
}

const PREVIEWS_KEPT = 3

/* Still frames at chosen moments, so an agent can look before it exports. */
export const runPreview = async (db: Db, job: JobRow) => {
  const project = await loadProject(db, job.projectId)
  const { doc, page: file } = await compileFor(project, job)
  const dir = projectDir(project.ownerId, project.id)
  const { times } = job.params as { times: number[] }
  const rel = `previews/${job.id}`
  await fs.mkdir(path.join(dir, rel), { recursive: true })
  const { browser, page } = await openFilm(project.id, db, dir, file)
  try {
    for (let i = 0; i < times.length; i += 1) {
      const last = Math.max(0, Math.round(doc.duration * doc.fps) - 1)
      const frame = await page.evaluate(async (index) => {
        await (window as unknown as { __MOTION: { renderFrame: (n: number) => Promise<boolean> } }).__MOTION.renderFrame(index)
        const small = document.createElement('canvas')
        small.width = 1280
        small.height = 720
        small.getContext('2d')?.drawImage(document.getElementById('film') as HTMLCanvasElement, 0, 0, 1280, 720)
        return small.toDataURL('image/jpeg', 0.8).slice(23)
      }, Math.min(last, Math.round(times[i] * doc.fps)))
      await fs.writeFile(path.join(dir, rel, `${i}.jpg`), Buffer.from(frame, 'base64'))
      await setProgress(db, job.id, (i + 1) / times.length)
    }
  } finally {
    await browser.close()
  }
  await db.update(jobs).set({ resultPath: rel }).where(eq(jobs.id, job.id))
  const old = await db.select({ id: jobs.id }).from(jobs)
    .where(and(eq(jobs.projectId, project.id), eq(jobs.type, 'preview'))).orderBy(desc(jobs.createdAt)).offset(PREVIEWS_KEPT) as { id: string }[]
  await Promise.all(old.map((item) => fs.rm(path.join(dir, 'previews', item.id), { recursive: true, force: true })))
}
