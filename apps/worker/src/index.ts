import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'
import dotenv from 'dotenv'
import { drizzle } from 'drizzle-orm/node-postgres'
import { and, eq } from 'drizzle-orm'
import pg from 'pg'
import { fileURLToPath } from 'node:url'
import { assets, jobs, lyricDocs, projects } from '../../api/src/db/schema.js'
import { compileProject } from '../../api/src/lib/compile.js'
import { draftTimings, parseLyricText } from '../../api/src/lib/lyrics.js'
import { projectDir, readProjectDoc, writeProjectDoc } from '../../api/src/lib/project-fs.js'
import type { Shot } from '@bsharp/shared'

const execFileAsync = promisify(execFile)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
dotenv.config({ path: path.join(root, '.env') })

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 4 })
const db = drizzle({ client: pool })

const probeDuration = async (file: string) => {
  const { stdout } = await execFileAsync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file])
  return Number(stdout.trim()) || 0
}

const defaultShots = (duration: number, plates: { id: string }[]): Shot[] => {
  const shots: Shot[] = [{
    id: 'title',
    from: 0,
    to: Math.min(8, duration || 8),
    kind: 'title',
    kb: [1.04, 0.5, 0.5, 1.1, 0.5, 0.5],
    trans: 'fade',
    fade: 0.8,
    label: 'Title',
  }]
  const media = plates.length ? plates : [{ id: '' }]
  const start = shots[0].to
  const remain = Math.max(1, (duration || 30) - start)
  media.forEach((plate, index) => {
    const from = start + (remain * index) / media.length
    const to = start + (remain * (index + 1)) / media.length
    shots.push({
      id: `shot-${index + 1}`,
      from,
      to,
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

const runAnalyze = async (job: typeof jobs.$inferSelect) => {
  const [project] = await db.select().from(projects).where(eq(projects.id, job.projectId)).limit(1)
  if (!project) throw new Error('Project missing')
  const dir = projectDir(project.ownerId, project.id)
  const doc = await readProjectDoc(project.ownerId, project.id)
  const media = await db.select().from(assets).where(eq(assets.projectId, project.id))
  const audio = media.find((item) => item.kind === 'audio')
  if (audio) {
    const duration = await probeDuration(path.join(dir, audio.relPath))
    doc.duration = duration
    doc.audio = audio.relPath
    await db.update(projects).set({ durationMs: Math.round(duration * 1000), updatedAt: new Date() }).where(eq(projects.id, project.id))
    await db.update(assets).set({ durationMs: Math.round(duration * 1000) }).where(eq(assets.id, audio.id))
  }
  const plates = media.filter((item) => item.kind === 'still' || item.kind === 'clip')
  doc.shots = defaultShots(doc.duration, plates)
  if (!doc.lyrics.length) {
    const lyricFile = path.join(dir, 'lyrics/source.txt')
    try {
      const text = await fs.readFile(lyricFile, 'utf8')
      doc.lyrics = draftTimings(parseLyricText(text), doc.duration)
    } catch {
      doc.lyrics = draftTimings(['Paste lyrics in the editor', 'Then time each word by ear'], doc.duration || 30)
    }
  }
  await writeProjectDoc(project.ownerId, project.id, doc)
  await db.update(lyricDocs).set({ lines: doc.lyrics, updatedAt: new Date() }).where(eq(lyricDocs.projectId, project.id))
  await compileProject(project.ownerId, project.id)
}

const runExport = async (job: typeof jobs.$inferSelect) => {
  const [project] = await db.select().from(projects).where(eq(projects.id, job.projectId)).limit(1)
  if (!project) throw new Error('Project missing')
  await compileProject(project.ownerId, project.id)
  const dir = projectDir(project.ownerId, project.id)
  const doc = await readProjectDoc(project.ownerId, project.id)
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
    if (i % 12 === 0) {
      await db.update(jobs).set({ progress: i / frames, updatedAt: new Date() }).where(eq(jobs.id, job.id))
    }
  }
  await browser.close()
  const audio = path.join(dir, doc.audio)
  await execFileAsync('ffmpeg', [
    '-y', '-framerate', String(doc.fps), '-i', path.join(frameDir, '%06d.jpg'),
    '-i', audio, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', out,
  ])
  await db.update(jobs).set({ resultPath: `exports/${job.id}.mp4` }).where(eq(jobs.id, job.id))
}

const tick = async () => {
  const claimed = await pool.query(`
    update jobs set status = 'running', updated_at = now()
    where id = (
      select id from jobs where status = 'queued' order by created_at asc for update skip locked limit 1
    )
    returning *
  `)
  const row = claimed.rows[0] as { id: string } | undefined
  if (!row) return
  const [job] = await db.select().from(jobs).where(eq(jobs.id, row.id)).limit(1)
  if (!job) return
  try {
    if (job.type === 'analyze' || job.type === 'compile') await runAnalyze(job)
    if (job.type === 'export') await runExport(job)
    await db.update(jobs).set({ status: 'done', progress: 1, updatedAt: new Date() }).where(eq(jobs.id, job.id))
  } catch (error) {
    await db.update(jobs).set({ status: 'error', error: String((error as Error).message || error), updatedAt: new Date() }).where(eq(jobs.id, job.id))
  }
}

console.log('BSharp worker started')
setInterval(() => { tick().catch((error) => console.error(error)) }, 1000)
