import fs from 'node:fs/promises'
import path from 'node:path'
import { eq } from 'drizzle-orm'
import type { LyricLine, ProjectDoc } from '@bsharp/shared'
import { jobs, projects } from '../../api/src/db/schema.js'
import { compileProject, installTemplate, resolveTemplateId, writeProjectData } from '../../api/src/lib/compile.js'
import { snapshotFilmVersion } from '../../api/src/lib/versions.js'
import { alignLyricsToWords, draftTimings, parseLyricText } from '../../api/src/lib/lyrics.js'
import { projectDir, readProjectDoc, writeFilmJs, writeProjectDoc } from '../../api/src/lib/project-fs.js'
import { grokComplete, parseJsonBlock } from './grok.js'
import { recordGrokUsage, remainingCredits } from './credits.js'
import { runAlign, runTranscribe } from './pipeline.js'

type Db = {
  select: any
  update: any
  insert: any
  delete: any
}

type JobRow = { id: string; projectId: string; ownerId: string }

const setProgress = async (db: Db, jobId: string, progress: number) => {
  await db.update(jobs).set({ progress, updatedAt: new Date() }).where(eq(jobs.id, jobId))
}

const loadProject = async (db: Db, projectId: string) => {
  const [project] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1)
  if (!project) throw new Error('Project missing')
  return project as typeof projects.$inferSelect
}

const lyricSystem = `You clean karaoke lyrics. Return JSON only:
{"lines":[{"text":"sung line","chorus":false}]}
Keep the sung language. Fix spelling and line breaks. Do not invent extra verses. Do not add timestamps.`

const filmSystem = `You are a karaoke music-video coder. Return only the film script with these markers and nothing else:
<<<FILM_JS>>>
...
Rules:
- The studio preview uses one global karaoke.template.html. Do not write HTML.
- film.js must define window.KaraokeFilm.boot(PROJECT) and return renderExact(t).
- window.PROJECT holds title, artist, audio, lyrics, shots, assets, palette, lyricStyle, duration, fps.
- Use SingAlong.create for karaoke lyric animation. Honor PROJECT.lyricStyle.
- Use only relative project assets. Do not fetch remote media.
- Every frame is a deterministic function of time. No Math.random.
- Write a complete coded motion graphic, not a slideshow stub.`

const cleanLyrics = async (db: Db, job: JobRow, project: typeof projects.$inferSelect, doc: ProjectDoc, draft: string) => {
  const result = await grokComplete({
    cacheKey: `${project.id}-lyrics`,
    system: lyricSystem,
    user: [
      `Title: ${project.title}`,
      `Artist: ${project.artist}`,
      `Language: ${doc.language}`,
      `Instructions: ${doc.instructions || project.instructions || ''}`,
      'Draft lyrics:',
      draft,
    ].join('\n'),
  })
  await recordGrokUsage(db, { userId: project.ownerId, projectId: project.id, jobId: job.id, kind: 'grok-lyrics', usage: result.usage })
  const parsed = parseJsonBlock<{ lines?: { text?: string; chorus?: boolean }[] }>(result.text)
  const lines = (parsed.lines || []).map((line) => String(line.text || '').trim()).filter(Boolean)
  if (!lines.length) throw new Error('Grok returned no lyric lines')
  return lines.map((text, index) => ({ text, chorus: Boolean(parsed.lines?.[index]?.chorus) }))
}

const codeFilm = async (db: Db, job: JobRow, project: typeof projects.$inferSelect, doc: ProjectDoc, repair?: string) => {
  const dir = projectDir(project.ownerId, project.id)
  const templateId = resolveTemplateId(doc.templateId || project.templateId)
  const [currentFilm, projectData] = await Promise.all([
    fs.readFile(path.join(dir, 'film.js'), 'utf8'),
    fs.readFile(path.join(dir, 'project-data.js'), 'utf8'),
  ])
  const result = await grokComplete({
    cacheKey: `${project.id}-film`,
    system: filmSystem,
    user: [
      `Template: ${templateId}`,
      `Lyric style: ${doc.lyricStyle || project.lyricStyle}`,
      `Title: ${project.title}`,
      `Artist: ${project.artist}`,
      `Instructions: ${doc.instructions || project.instructions || 'Make a cinematic karaoke music video.'}`,
      repair ? `The previous film failed validation: ${repair}` : 'Write the complete karaoke film.js from this template.',
      'Current film.js:',
      currentFilm,
      'Project data:',
      projectData,
    ].join('\n\n'),
  })
  await recordGrokUsage(db, {
    userId: project.ownerId,
    projectId: project.id,
    jobId: job.id,
    kind: repair ? 'grok-repair' : 'grok-film',
    usage: result.usage,
  })
  const filmMatch = result.text.match(/<<<FILM_JS>>>\s*([\s\S]*)$/)
  let nextFilm = filmMatch?.[1]?.trim() || ''
  if (!nextFilm) {
    const parsed = parseJsonBlock<{ filmJs?: string }>(result.text)
    nextFilm = parsed.filmJs || ''
  }
  nextFilm = nextFilm.replace(/^```(?:javascript|js)?\s*/, '').replace(/```$/, '').trim()
  if (!nextFilm.includes('KaraokeFilm')) {
    throw new Error('Grok did not return a complete karaoke film')
  }
  await writeFilmJs(project.ownerId, project.id, nextFilm)
}

const validateFilm = async (dir: string) => {
  const { chromium } = await import('playwright')
  const browser = await chromium.launch({ headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
    await page.goto(`file://${path.join(dir, 'karaoke.html')}?export=1`)
    await page.waitForFunction(() => (window as unknown as { __MOTION?: { isReady?: boolean } }).__MOTION?.isReady, null, { timeout: 20000 })
    await page.evaluate(async () => {
      await (window as unknown as { __MOTION: { renderFrame: (n: number) => Promise<boolean> } }).__MOTION.renderFrame(0)
    })
  } finally {
    await browser.close()
  }
}

export const runProduce = async (db: Db, job: JobRow) => {
  const project = await loadProject(db, job.projectId)
  const dir = projectDir(project.ownerId, project.id)
  let doc = await readProjectDoc(project.ownerId, project.id)
  if (!doc.vocalStem || !doc.instrumentalStem) throw new Error('Upload a vocal stem and an instrumental stem first')
  if ((await remainingCredits(db, project.ownerId)) <= 0) throw new Error('No AI credits remaining this month')

  await setProgress(db, job.id, 0.05)
  doc.audio = doc.instrumentalStem

  const rebuilding = Boolean(doc.produced)
  if (rebuilding && doc.version) {
    await snapshotFilmVersion(project.ownerId, project.id, doc.version)
  }

  await setProgress(db, job.id, 0.35)
  if (!doc.lyrics.length) {
    await runTranscribe(db, job)
    doc = await readProjectDoc(project.ownerId, project.id)
  }

  if (!rebuilding) {
    const draft = doc.lyrics.map((line) => line.text).join('\n') || (await fs.readFile(path.join(dir, 'lyrics/source.txt'), 'utf8').catch(() => ''))
    if (!draft.trim()) throw new Error('Add lyrics or generate them from the vocal')
    const cleaned = await cleanLyrics(db, job, project, doc, draft)
    doc.lyrics = draftTimings(cleaned.map((line) => line.text), doc.duration || 180).map((line, index) => ({
      ...line,
      chorus: cleaned[index]?.chorus,
    }))
    await writeProjectDoc(project.ownerId, project.id, doc)
    await fs.writeFile(path.join(dir, 'lyrics/source.txt'), doc.lyrics.map((line: LyricLine) => line.text).join('\n'))

    await setProgress(db, job.id, 0.55)
    await runAlign(db, job)
    doc = await readProjectDoc(project.ownerId, project.id)
  } else if (!doc.lyrics.length) {
    throw new Error('Add lyrics before rebuilding')
  }
  doc = await readProjectDoc(project.ownerId, project.id)
  doc.templateId = resolveTemplateId(doc.templateId || project.templateId)
  doc.lyricStyle = doc.lyricStyle || (project.lyricStyle as ProjectDoc['lyricStyle']) || 'bounce-ball'
  doc.instructions = doc.instructions || project.instructions || ''
  if (doc.instrumentalStem) doc.audio = doc.instrumentalStem
  await writeProjectDoc(project.ownerId, project.id, doc)

  await setProgress(db, job.id, 0.65)
  await installTemplate(project.ownerId, project.id, doc.templateId)
  await writeProjectData(project.ownerId, project.id)
  await codeFilm(db, job, project, doc)

  await setProgress(db, job.id, 0.85)
  try {
    await validateFilm(dir)
  } catch (error) {
    await codeFilm(db, job, project, doc, String((error as Error).message || error))
    await validateFilm(dir)
  }

  doc = await readProjectDoc(project.ownerId, project.id)
  doc.produced = true
  doc.version = (doc.version || 0) + 1
  await writeProjectDoc(project.ownerId, project.id, doc)
  await db.update(projects).set({ produced: true, status: 'ready', updatedAt: new Date() }).where(eq(projects.id, project.id))
  await compileProject(project.ownerId, project.id)
  await snapshotFilmVersion(project.ownerId, project.id, doc.version)
  await setProgress(db, job.id, 0.98)
}
