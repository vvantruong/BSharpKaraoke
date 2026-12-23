import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import Fastify from 'fastify'
import cors from '@fastify/cors'
import multipart from '@fastify/multipart'
import { fromNodeHeaders } from 'better-auth/node'
import { and, desc, eq, inArray, sql } from 'drizzle-orm'
import { auth } from './auth.js'
import { db } from './db/client.js'
import { assets, jobs, lyricDocs, projects, user } from './db/schema.js'
import { env } from './env.js'
import { compileProject, hydrateProjectDoc } from './lib/compile.js'
import { listFilmVersions, restoreFilmVersion } from './lib/versions.js'
import { getCreditBalance, requireCredits } from './lib/credits.js'
import { newId, slugify } from './lib/ids.js'
import { lyricsToText, parseLyricSheet, timeSheet } from './lib/lyrics.js'
import { readPeaks, PEAK_RATE } from './lib/audio-analysis.js'
import { applyPatch, parsePatch } from './lib/doc-patch.js'
import { jobTypes, type JobType, type ProjectDoc } from '@bsharp/shared'
import { blankDoc, ensureProjectDir, projectDir, readProjectDoc, writeProjectDoc } from './lib/project-fs.js'
import { buildShots, fitShots, probeDuration } from './lib/timeline.js'
import { requireAdmin, requireUser } from './lib/session.js'

const app = Fastify({ logger: true })

await app.register(cors, {
  origin: [env.clientOrigin, env.publicUrl],
  credentials: true,
})
await app.register(multipart, { limits: { fileSize: 500 * 1024 * 1024 } })

app.route({
  method: ['GET', 'POST'],
  url: '/api/auth/*',
  async handler(request, reply) {
    const url = new URL(request.url, `http://${request.headers.host}`)
    const headers = fromNodeHeaders(request.headers)
    const req = new Request(url.toString(), {
      method: request.method,
      headers,
      ...(request.body ? { body: JSON.stringify(request.body) } : {}),
    })
    const response = await auth.handler(req)
    reply.status(response.status)
    response.headers.forEach((value, key) => reply.header(key, value))
    return reply.send(response.body ? await response.text() : null)
  },
})

app.get('/api/health', async () => ({ ok: true }))

app.get('/api/me', async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  const credits = await getCreditBalance(session.user.id)
  return { user: session.user, credits }
})

app.get('/api/credits', async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  return getCreditBalance(session.user.id)
})

app.get('/api/features', async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  return { ai: Boolean(env.xaiApiKey) }
})

app.get('/api/admin/users', async (request, reply) => {
  const session = await requireAdmin(request, reply)
  if (!session) return
  const rows = await db.select({
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    banned: user.banned,
    monthlyCredits: user.monthlyCredits,
    createdAt: user.createdAt,
  }).from(user).orderBy(desc(user.createdAt))
  const users = await Promise.all(rows.map(async (row) => ({ ...row, credits: await getCreditBalance(row.id) })))
  return { users }
})

app.patch('/api/admin/users/:id', async (request, reply) => {
  const session = await requireAdmin(request, reply)
  if (!session) return
  const { id } = request.params as { id: string }
  const body = request.body as { role?: string; banned?: boolean; monthlyCredits?: number }
  await db.update(user).set({
    ...(body.role ? { role: body.role } : {}),
    ...(typeof body.banned === 'boolean' ? { banned: body.banned } : {}),
    ...(typeof body.monthlyCredits === 'number' ? { monthlyCredits: Math.max(0, Math.round(body.monthlyCredits)) } : {}),
    updatedAt: new Date(),
  }).where(eq(user.id, id))
  return { ok: true }
})

app.get('/api/projects', async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  const rows = await db.select({
    id: projects.id,
    title: projects.title,
    artist: projects.artist,
    durationMs: projects.durationMs,
    updatedAt: projects.updatedAt,
    accent: sql<string | null>`${projects.doc}->'palette'->>'accent'`,
    ink: sql<string | null>`${projects.doc}->'palette'->>'ink'`,
    lines: sql<number>`coalesce(jsonb_array_length(${projects.doc}->'lyrics'), 0)`,
  }).from(projects).where(eq(projects.ownerId, session.user.id)).orderBy(desc(projects.updatedAt))
  const ids = rows.map((row) => row.id)
  const [stills, exported] = ids.length ? await Promise.all([
    db.select({ projectId: assets.projectId, relPath: assets.relPath }).from(assets)
      .where(and(inArray(assets.projectId, ids), eq(assets.kind, 'still'))).orderBy(assets.createdAt),
    db.select({ projectId: jobs.projectId }).from(jobs)
      .where(and(inArray(jobs.projectId, ids), eq(jobs.type, 'export'), eq(jobs.status, 'done'))),
  ]) : [[], []]
  return {
    projects: rows.map((row) => ({
      ...row,
      cover: stills.find((item) => item.projectId === row.id)?.relPath || null,
      exported: exported.some((item) => item.projectId === row.id),
    })),
  }
})

app.post('/api/projects', async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  const body = (request.body || {}) as { title?: string; artist?: string }
  const title = (body.title || '').trim().slice(0, 200) || 'Untitled karaoke'
  const artist = (body.artist || '').trim().slice(0, 200)
  const id = newId()
  const slug = `${slugify(title)}-${id.slice(0, 8)}`
  await db.insert(projects).values({ id, ownerId: session.user.id, title, artist, slug, language: 'auto' })
  await writeProjectDoc(session.user.id, id, blankDoc(title, artist, 'auto'))
  await compileProject(session.user.id, id)
  return { id, slug }
})

const loadOwnedProject = async (userId: string, projectId: string, isAdmin: boolean) => {
  const [row] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1)
  if (!row) return null
  if (row.ownerId !== userId && !isAdmin) return null
  return row
}

const isAdminUser = (session: { user: { role?: string | null } }) => session.user.role === 'admin'

app.get('/api/projects/:id', async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  const { id } = request.params as { id: string }
  const isAdmin = (session.user as { role?: string }).role === 'admin'
  const row = await loadOwnedProject(session.user.id, id, isAdmin)
  if (!row) return reply.code(404).send({ error: 'Project not found' })
  const { doc, rows: media } = await hydrateProjectDoc(row.ownerId, row.id)
  const jobRows = await db.select().from(jobs).where(eq(jobs.projectId, id)).orderBy(desc(jobs.createdAt))
  return { project: row, doc, assets: media, jobs: jobRows }
})

app.patch('/api/projects/:id', async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  const { id } = request.params as { id: string }
  const row = await loadOwnedProject(session.user.id, id, isAdminUser(session))
  if (!row) return reply.code(404).send({ error: 'Project not found' })
  const parsed = parsePatch(request.body)
  if ('error' in parsed) return reply.code(400).send({ error: `Could not save ${parsed.error}` })
  const doc = applyPatch(await readProjectDoc(row.ownerId, id), parsed.patch)
  await writeProjectDoc(row.ownerId, id, doc)
  await compileProject(row.ownerId, id)
  return { ok: true }
})

app.delete('/api/projects/:id', async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  const { id } = request.params as { id: string }
  const row = await loadOwnedProject(session.user.id, id, isAdminUser(session))
  if (!row) return reply.code(404).send({ error: 'Project not found' })
  await db.delete(projects).where(eq(projects.id, id))
  await fsp.rm(projectDir(row.ownerId, id), { recursive: true, force: true })
  return { ok: true }
})

app.post('/api/projects/:id/assets', async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  const { id } = request.params as { id: string }
  const row = await loadOwnedProject(session.user.id, id, isAdminUser(session))
  if (!row) return reply.code(404).send({ error: 'Project not found' })
  const file = await request.file()
  if (!file) return reply.code(400).send({ error: 'File required' })
  const byName: Record<string, string> = { '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.flac': 'audio/flac', '.ogg': 'audio/ogg', '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif' }
  const mime = /^(audio|video|image)\//.test(file.mimetype) ? file.mimetype : byName[path.extname(file.filename || '').toLowerCase()] || file.mimetype
  const roleField = file.fields.role
  const role = roleField && 'value' in roleField ? String(roleField.value) : ''
  const stemRole = role === 'vocal' || role === 'instrumental' ? role : null
  const kind = stemRole ? 'stem' : mime.startsWith('audio/') ? 'audio' : mime.startsWith('video/') ? 'clip' : mime.startsWith('image/') ? 'still' : null
  if (!kind) return reply.code(400).send({ error: 'Upload audio, image, or video' })
  if (stemRole && !mime.startsWith('audio/')) return reply.code(400).send({ error: 'Stems must be audio files' })
  const assetId = newId()
  const ext = path.extname(file.filename || '') || (kind === 'audio' || kind === 'stem' ? '.wav' : kind === 'clip' ? '.mp4' : '.jpg')
  const folder = stemRole ? 'stems' : kind === 'audio' ? 'audio' : kind === 'clip' ? 'clips' : 'stills'
  const relPath = `assets/${folder}/${assetId}${ext}`
  const dir = await ensureProjectDir(row.ownerId, id)
  const dest = path.join(dir, relPath)
  await pipeline(file.file, fs.createWriteStream(dest))
  if (file.file.truncated) {
    await fsp.rm(dest, { force: true })
    return reply.code(413).send({ error: 'That file is larger than 500 MB' })
  }
  const length = kind === 'still' ? 0 : await probeDuration(dest)
  if (kind !== 'still' && !length) {
    await fsp.rm(dest, { force: true })
    return reply.code(400).send({ error: `${file.filename} could not be read. Try exporting it again as ${kind === 'clip' ? 'MP4' : 'MP3 or WAV'}.` })
  }
  const stat = await fsp.stat(dest)
  await db.insert(assets).values({
    id: assetId,
    projectId: id,
    kind,
    relPath,
    mime,
    bytes: stat.size,
    durationMs: length ? Math.round(length * 1000) : null,
    originalName: file.filename || relPath,
  })
  const doc = await readProjectDoc(row.ownerId, id)
  const media = await db.select().from(assets).where(eq(assets.projectId, id))
  const plates = media.filter((item) => item.kind === 'still' || item.kind === 'clip').map((item) => ({ id: item.id }))
  const sets = async (duration: number) => {
    doc.duration = duration
    doc.shots = doc.shots.some((shot) => shot.plate) ? fitShots(doc.shots, duration) : buildShots(duration, plates)
  }
  if (stemRole === 'vocal') {
    doc.vocalStem = relPath
    await fsp.rm(path.join(dir, 'lyrics/heard.json'), { force: true })
    if (!doc.audio) await sets(length)
  } else if (stemRole === 'instrumental') {
    doc.instrumentalStem = relPath
    doc.audio = relPath
    await sets(length)
  } else if (kind === 'audio') {
    doc.originalAudio = relPath
    if (!doc.instrumentalStem) {
      doc.audio = relPath
      await sets(length)
    }
  } else if (!doc.shots.some((shot) => shot.plate)) {
    doc.shots = buildShots(doc.duration, plates)
  }
  await writeProjectDoc(row.ownerId, id, doc)
  await db.update(projects).set({ updatedAt: new Date() }).where(eq(projects.id, id))
  await compileProject(row.ownerId, id)
  return { id: assetId, kind, relPath }
})

app.delete('/api/projects/:id/assets/:assetId', async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  const { id, assetId } = request.params as { id: string; assetId: string }
  const row = await loadOwnedProject(session.user.id, id, isAdminUser(session))
  if (!row) return reply.code(404).send({ error: 'Project not found' })
  const [asset] = await db.select().from(assets).where(and(eq(assets.id, assetId), eq(assets.projectId, id))).limit(1)
  if (!asset) return reply.code(404).send({ error: 'File not found' })
  if (asset.kind !== 'still' && asset.kind !== 'clip') return reply.code(400).send({ error: 'Replace audio by uploading a new file' })
  const doc = await readProjectDoc(row.ownerId, id)
  doc.shots = doc.shots.map((shot) => (shot.plate === assetId ? { ...shot, plate: '' } : shot))
  await writeProjectDoc(row.ownerId, id, doc)
  await db.delete(assets).where(eq(assets.id, assetId))
  await fsp.rm(path.join(projectDir(row.ownerId, id), asset.relPath), { force: true })
  await compileProject(row.ownerId, id)
  return { ok: true }
})

app.get('/api/projects/:id/peaks/:track', async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  const { id, track } = request.params as { id: string; track: string }
  const row = await loadOwnedProject(session.user.id, id, isAdminUser(session))
  if (!row) return reply.code(404).send({ error: 'Project not found' })
  const doc = await readProjectDoc(row.ownerId, id)
  const rel = track === 'vocal' ? doc.vocalStem : doc.audio
  if (!rel) return { rate: PEAK_RATE, peaks: [] }
  try {
    return { rate: PEAK_RATE, peaks: await readPeaks(path.join(projectDir(row.ownerId, id), rel)) }
  } catch {
    return { rate: PEAK_RATE, peaks: [] }
  }
})

app.get('/api/projects/:id/versions', async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  const { id } = request.params as { id: string }
  const row = await loadOwnedProject(session.user.id, id, isAdminUser(session))
  if (!row) return reply.code(404).send({ error: 'Project not found' })
  return { versions: await listFilmVersions(row.ownerId, id) }
})

app.post('/api/projects/:id/versions/:version/restore', async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  const { id, version } = request.params as { id: string; version: string }
  const row = await loadOwnedProject(session.user.id, id, isAdminUser(session))
  if (!row) return reply.code(404).send({ error: 'Project not found' })
  const next = Number(version)
  if (!next) return reply.code(400).send({ error: 'Unknown version' })
  try {
    const doc = await restoreFilmVersion(row.ownerId, id, next)
    await db.update(projects).set({ produced: true, updatedAt: new Date() }).where(eq(projects.id, id))
    await compileProject(row.ownerId, id)
    return { doc }
  } catch {
    return reply.code(404).send({ error: 'Version not found' })
  }
})

const enqueue = async (ownerId: string, projectId: string, type: JobType) => {
  const [open] = await db.select().from(jobs)
    .where(and(eq(jobs.projectId, projectId), eq(jobs.type, type), inArray(jobs.status, ['queued', 'running']), sql`${jobs.updatedAt} > now() - interval '10 minutes'`)).limit(1)
  if (open) return open.id
  const id = newId()
  await db.insert(jobs).values({ id, projectId, ownerId, type, status: 'queued' })
  return id
}

/* Paste in, singable lines out. The rules run at once, then the worker lets the AI refine them
   (when asked) and matches every word to the vocal stem. */
app.post('/api/projects/:id/lyrics/parse', async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  const { id } = request.params as { id: string }
  const row = await loadOwnedProject(session.user.id, id, isAdminUser(session))
  if (!row) return reply.code(404).send({ error: 'Project not found' })
  const body = (request.body || {}) as { text?: string; ai?: boolean }
  const text = String(body.text || '').slice(0, 60000)
  const sheet = parseLyricSheet(text)
  if (!sheet.length) return reply.code(400).send({ error: 'No sung lines found in that text' })
  const ai = Boolean(body.ai && env.xaiApiKey)
  if (ai) {
    try {
      await requireCredits(row.ownerId)
    } catch (error) {
      return reply.code(402).send({ error: error instanceof Error ? error.message : 'No AI credits remaining this month' })
    }
  }
  const doc = await readProjectDoc(row.ownerId, id)
  doc.lyrics = timeSheet(sheet, doc.duration)
  const dir = await ensureProjectDir(row.ownerId, id)
  await fsp.writeFile(path.join(dir, 'lyrics/raw.txt'), text)
  await fsp.writeFile(path.join(dir, 'lyrics/parse.json'), JSON.stringify({ ai }))
  await fsp.writeFile(path.join(dir, 'lyrics/source.txt'), lyricsToText(doc.lyrics))
  await writeProjectDoc(row.ownerId, id, doc)
  await db.update(lyricDocs).set({ source: 'pasted' }).where(eq(lyricDocs.projectId, id))
  await compileProject(row.ownerId, id)
  const jobId = ai || doc.vocalStem ? await enqueue(row.ownerId, id, 'parse') : null
  return { lyrics: doc.lyrics, jobId }
})

app.post('/api/projects/:id/jobs/:type', async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  const { id, type } = request.params as { id: string; type: JobType }
  if (!jobTypes.includes(type)) return reply.code(400).send({ error: 'Unknown job' })
  const row = await loadOwnedProject(session.user.id, id, isAdminUser(session))
  if (!row) return reply.code(404).send({ error: 'Project not found' })
  const doc: ProjectDoc = await readProjectDoc(row.ownerId, id)
  if (type === 'export' && !doc.audio) return reply.code(400).send({ error: 'Add a backing track first' })
  if (type === 'separate' && !doc.originalAudio) return reply.code(400).send({ error: 'Upload the full song first' })
  if (type === 'align' && !doc.lyrics.length) return reply.code(400).send({ error: 'Add lyrics first' })
  if ((type === 'align' || type === 'transcribe') && !doc.vocalStem && !doc.originalAudio) return reply.code(400).send({ error: 'Add the vocal stem first' })
  if (type === 'produce') {
    if (!doc.audio) return reply.code(400).send({ error: 'Add a backing track first' })
    if (!env.xaiApiKey) return reply.code(400).send({ error: 'Add XAI_API_KEY to .env to use the AI director' })
    try {
      await requireCredits(row.ownerId)
    } catch (error) {
      return reply.code(402).send({ error: error instanceof Error ? error.message : 'No AI credits remaining this month' })
    }
  }
  return { jobId: await enqueue(row.ownerId, id, type) }
})

app.post('/api/jobs/:id/cancel', async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  const { id } = request.params as { id: string }
  const [job] = await db.select().from(jobs).where(eq(jobs.id, id)).limit(1)
  if (!job || (job.ownerId !== session.user.id && !isAdminUser(session))) return reply.code(404).send({ error: 'Job not found' })
  await db.update(jobs).set({ status: 'cancelled', updatedAt: new Date() }).where(and(eq(jobs.id, id), inArray(jobs.status, ['queued', 'running'])))
  return { ok: true }
})

app.get('/api/jobs/:id', async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  const { id } = request.params as { id: string }
  const [job] = await db.select().from(jobs).where(eq(jobs.id, id)).limit(1)
  if (job && job.ownerId !== session.user.id && !isAdminUser(session)) return reply.code(404).send({ error: 'Job not found' })
  if (!job) return reply.code(404).send({ error: 'Job not found' })
  return { job }
})

const mimeFor = (file: string) => {
  const ext = path.extname(file).toLowerCase()
  const types: Record<string, string> = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.m4a': 'audio/mp4',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.mov': 'video/quicktime',
    '.flac': 'audio/flac',
    '.ogg': 'audio/ogg',
    '.aac': 'audio/aac',
    '.json': 'application/json',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
  }
  return types[ext] || 'application/octet-stream'
}

const sendFile = async (request: { headers: { range?: string } }, reply: { code: (n: number) => unknown; header: (k: string, v: string | number) => unknown; type: (t: string) => { send: (b: unknown) => unknown } }, file: string) => {
  const stat = await fsp.stat(file)
  const mime = mimeFor(file)
  const range = request.headers.range
  if (range) {
    const [startText, endText] = range.replace(/bytes=/, '').split('-')
    const start = Math.max(0, Number(startText) || 0)
    const end = Math.min(stat.size - 1, endText ? Number(endText) : stat.size - 1)
    reply.code(206)
    reply.header('Content-Range', `bytes ${start}-${end}/${stat.size}`)
    reply.header('Accept-Ranges', 'bytes')
    reply.header('Content-Length', end - start + 1)
    return reply.type(mime).send(fs.createReadStream(file, { start, end }))
  }
  reply.header('Accept-Ranges', 'bytes')
  reply.header('Content-Length', stat.size)
  return reply.type(mime).send(fs.createReadStream(file))
}

app.get('/media/:projectId/*', async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  const { projectId } = request.params as { projectId: string }
  const isAdmin = (session.user as { role?: string }).role === 'admin'
  const row = await loadOwnedProject(session.user.id, projectId, isAdmin)
  if (!row) return reply.code(404).send({ error: 'Not found' })
  const rel = (request.params as { '*': string })['*'].split('?')[0]
  if (rel === 'karaoke.html' || rel === 'sing-along.js' || rel === 'film-runtime.js' || rel === 'film.js' || rel === 'project-data.js' || rel === 'spectrum.js' || rel === 'equalizer.js') {
    const projectFile = path.join(projectDir(row.ownerId, row.id), rel)
    const missingCompiledFile = !fs.existsSync(projectFile) || (rel === 'karaoke.html' && !fs.existsSync(path.join(projectDir(row.ownerId, row.id), 'project-data.js')))
    if (missingCompiledFile || rel === 'karaoke.html') await compileProject(row.ownerId, row.id)
    if (fs.existsSync(projectFile)) return sendFile(request, reply, projectFile)
    return reply.code(404).send({ error: 'Missing file' })
  }
  const dir = projectDir(row.ownerId, row.id)
  const file = path.normalize(path.join(dir, rel))
  if (!file.startsWith(dir + path.sep)) return reply.code(400).send({ error: 'Bad path' })
  if (!fs.existsSync(file)) return reply.code(404).send({ error: 'Missing file' })
  return sendFile(request, reply, file)
})

await fsp.mkdir(env.dataDir, { recursive: true })
await app.listen({ port: env.port, host: '0.0.0.0' })
