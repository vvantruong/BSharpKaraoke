import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import Fastify from 'fastify'
import cors from '@fastify/cors'
import multipart from '@fastify/multipart'
import { fromNodeHeaders } from 'better-auth/node'
import { and, desc, eq } from 'drizzle-orm'
import { auth } from './auth.js'
import { db } from './db/client.js'
import { assets, jobs, lyricDocs, projects, user } from './db/schema.js'
import { env } from './env.js'
import { compileProject, hydrateProjectDoc } from './lib/compile.js'
import { listFilmVersions, restoreFilmVersion } from './lib/versions.js'
import { getCreditBalance, requireCredits } from './lib/credits.js'
import { newId, slugify } from './lib/ids.js'
import { draftTimings, lyricsToText, parseLyricText } from './lib/lyrics.js'
import { isLyricStyleId, isTemplateId, lyricStyles, listTemplates } from './lib/templates.js'
import { jobTypes } from '@bsharp/shared'
import { blankDoc, ensureProjectDir, projectDir, readProjectDoc, writeProjectDoc } from './lib/project-fs.js'
import { buildShots, probeDuration } from './lib/timeline.js'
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

app.get('/api/templates', async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  return { templates: await listTemplates(), lyricStyles }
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
  const rows = await db.select().from(projects).where(eq(projects.ownerId, session.user.id)).orderBy(desc(projects.updatedAt))
  return { projects: rows }
})

app.post('/api/projects', async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  const body = request.body as { title?: string; artist?: string; language?: string; templateId?: string; lyricStyle?: string; instructions?: string }
  const title = (body.title || 'Untitled karaoke').trim()
  const id = newId()
  const slug = `${slugify(title)}-${id.slice(0, 8)}`
  const templateId = body.templateId && isTemplateId(body.templateId) ? body.templateId : 'cinematic'
  const lyricStyle = body.lyricStyle && isLyricStyleId(body.lyricStyle) ? body.lyricStyle : 'bounce-ball'
  await db.insert(projects).values({
    id,
    ownerId: session.user.id,
    title,
    artist: body.artist || '',
    slug,
    language: body.language || 'en',
    templateId,
    lyricStyle,
    instructions: body.instructions || '',
  })
  const doc = blankDoc(title, body.artist || '', body.language || 'en')
  doc.templateId = templateId
  doc.lyricStyle = lyricStyle
  doc.instructions = body.instructions || ''
  await writeProjectDoc(session.user.id, id, doc)
  await db.insert(lyricDocs).values({ id: newId(), projectId: id, language: body.language || 'en', lines: [] })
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
  const body = request.body as { title?: string; artist?: string; language?: string; templateId?: string; lyricStyle?: string; instructions?: string; doc?: unknown }
  if (body.title || body.artist || body.language || body.templateId || body.lyricStyle || typeof body.instructions === 'string') {
    await db.update(projects).set({
      title: body.title ?? row.title,
      artist: body.artist ?? row.artist,
      language: body.language ?? row.language,
      templateId: body.templateId && isTemplateId(body.templateId) ? body.templateId : row.templateId,
      lyricStyle: body.lyricStyle && isLyricStyleId(body.lyricStyle) ? body.lyricStyle : row.lyricStyle,
      instructions: typeof body.instructions === 'string' ? body.instructions : row.instructions,
      updatedAt: new Date(),
    }).where(eq(projects.id, id))
  }
  if (body.doc) {
    await writeProjectDoc(row.ownerId, id, body.doc as never)
    await db.update(lyricDocs).set({ lines: (body.doc as { lyrics: unknown }).lyrics, updatedAt: new Date() }).where(eq(lyricDocs.projectId, id))
  } else if (body.language || body.templateId || body.lyricStyle || typeof body.instructions === 'string') {
    const doc = await readProjectDoc(row.ownerId, id)
    if (body.language) doc.language = body.language
    if (body.templateId && isTemplateId(body.templateId)) doc.templateId = body.templateId
    if (body.lyricStyle && isLyricStyleId(body.lyricStyle)) doc.lyricStyle = body.lyricStyle
    if (typeof body.instructions === 'string') doc.instructions = body.instructions
    await writeProjectDoc(row.ownerId, id, doc)
  }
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
  const mime = file.mimetype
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
  const stat = await fsp.stat(dest)
  await db.insert(assets).values({
    id: assetId,
    projectId: id,
    kind,
    relPath,
    mime,
    bytes: stat.size,
    originalName: file.filename || relPath,
  })
  const doc = await readProjectDoc(row.ownerId, id)
  const media = await db.select().from(assets).where(eq(assets.projectId, id))
  const plates = media.filter((item) => item.kind === 'still' || item.kind === 'clip').map((item) => ({ id: item.id }))
  if (stemRole === 'vocal') {
    doc.vocalStem = relPath
  } else if (stemRole === 'instrumental') {
    doc.instrumentalStem = relPath
    doc.audio = relPath
    const duration = await probeDuration(dest)
    if (duration) {
      doc.duration = duration
      await db.update(projects).set({ durationMs: Math.round(duration * 1000) }).where(eq(projects.id, id))
    }
    doc.shots = buildShots(doc.duration, plates)
  } else if (kind === 'audio') {
    doc.originalAudio = relPath
    if (!doc.instrumentalStem) doc.audio = relPath
    const duration = await probeDuration(dest)
    if (duration && !doc.instrumentalStem) {
      doc.duration = duration
      await db.update(projects).set({ durationMs: Math.round(duration * 1000) }).where(eq(projects.id, id))
    }
    if (!doc.shots.length) doc.shots = buildShots(doc.duration, plates)
  } else if (!doc.shots.some((shot) => shot.plate)) {
    doc.shots = buildShots(doc.duration, plates)
  } else {
    const empty = doc.shots.find((shot) => shot.kind === 'plate' && !shot.plate)
    if (empty) empty.plate = assetId
  }
  await writeProjectDoc(row.ownerId, id, doc)
  await db.update(projects).set({ updatedAt: new Date() }).where(eq(projects.id, id))
  await compileProject(row.ownerId, id)
  return { id: assetId, kind, relPath }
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

app.put('/api/projects/:id/lyrics', async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  const { id } = request.params as { id: string }
  const row = await loadOwnedProject(session.user.id, id, isAdminUser(session))
  if (!row) return reply.code(404).send({ error: 'Project not found' })
  const body = request.body as { text?: string; lines?: unknown }
  const doc = await readProjectDoc(row.ownerId, id)
  if (typeof body.text === 'string') {
    await fsp.writeFile(path.join(projectDir(row.ownerId, id), 'lyrics/source.txt'), body.text)
    doc.lyrics = draftTimings(parseLyricText(body.text), doc.duration || 180)
  } else if (Array.isArray(body.lines)) {
    doc.lyrics = body.lines as never
    await fsp.writeFile(path.join(projectDir(row.ownerId, id), 'lyrics/source.txt'), lyricsToText(doc.lyrics))
  }
  await writeProjectDoc(row.ownerId, id, doc)
  await db.update(lyricDocs).set({
    source: typeof body.text === 'string' ? 'pasted' : 'edited',
    lines: doc.lyrics,
    updatedAt: new Date(),
  }).where(eq(lyricDocs.projectId, id))
  await compileProject(row.ownerId, id)
  return { lyrics: doc.lyrics }
})

const enqueue = async (ownerId: string, projectId: string, type: string) => {
  const id = newId()
  await db.insert(jobs).values({ id, projectId, ownerId, type, status: 'queued' })
  return id
}

app.post('/api/projects/:id/jobs/:type', async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  const { id, type } = request.params as { id: string; type: string }
  if (!jobTypes.includes(type as typeof jobTypes[number])) return reply.code(400).send({ error: 'Unknown job' })
  const row = await loadOwnedProject(session.user.id, id, isAdminUser(session))
  if (!row) return reply.code(404).send({ error: 'Project not found' })
  if (type === 'produce') {
    const doc = await readProjectDoc(row.ownerId, id)
    if (!doc.vocalStem || !doc.instrumentalStem) return reply.code(400).send({ error: 'Upload a vocal stem and an instrumental stem first' })
    if (!env.xaiApiKey) return reply.code(400).send({ error: 'Missing XAI_API_KEY' })
    try {
      await requireCredits(row.ownerId)
    } catch (error) {
      return reply.code(402).send({ error: error instanceof Error ? error.message : 'No AI credits remaining this month' })
    }
  }
  const jobId = await enqueue(row.ownerId, id, type)
  return { jobId }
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
  if (rel === 'karaoke.html' || rel === 'sing-along.js' || rel === 'film-runtime.js' || rel === 'film.js' || rel === 'project-data.js') {
    const projectFile = path.join(projectDir(row.ownerId, row.id), rel)
    const missingCompiledFile = !fs.existsSync(projectFile) || (rel === 'karaoke.html' && !fs.existsSync(path.join(projectDir(row.ownerId, row.id), 'project-data.js')))
    if (missingCompiledFile) await compileProject(row.ownerId, row.id)
    if (fs.existsSync(projectFile)) return sendFile(request, reply, projectFile)
    return reply.code(404).send({ error: 'Missing file' })
  }
  const dir = projectDir(row.ownerId, row.id)
  const file = path.normalize(path.join(dir, rel))
  if (!file.startsWith(dir)) return reply.code(400).send({ error: 'Bad path' })
  if (!fs.existsSync(file)) return reply.code(404).send({ error: 'Missing file' })
  return sendFile(request, reply, file)
})

await fsp.mkdir(env.dataDir, { recursive: true })
await app.listen({ port: env.port, host: '0.0.0.0' })
