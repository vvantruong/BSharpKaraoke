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
import { compileProject } from './lib/compile.js'
import { newId, slugify } from './lib/ids.js'
import { draftTimings, parseLyricText } from './lib/lyrics.js'
import { blankDoc, ensureProjectDir, projectDir, readProjectDoc, writeProjectDoc } from './lib/project-fs.js'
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
  return { user: session.user }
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
    createdAt: user.createdAt,
  }).from(user).orderBy(desc(user.createdAt))
  return { users: rows }
})

app.patch('/api/admin/users/:id', async (request, reply) => {
  const session = await requireAdmin(request, reply)
  if (!session) return
  const { id } = request.params as { id: string }
  const body = request.body as { role?: string; banned?: boolean }
  await db.update(user).set({
    ...(body.role ? { role: body.role } : {}),
    ...(typeof body.banned === 'boolean' ? { banned: body.banned } : {}),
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
  const body = request.body as { title?: string; artist?: string; language?: string }
  const title = (body.title || 'Untitled karaoke').trim()
  const id = newId()
  const slug = `${slugify(title)}-${id.slice(0, 8)}`
  await db.insert(projects).values({
    id,
    ownerId: session.user.id,
    title,
    artist: body.artist || '',
    slug,
    language: body.language || 'en',
  })
  await writeProjectDoc(session.user.id, id, blankDoc(title, body.artist || '', body.language || 'en'))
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

app.get('/api/projects/:id', async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  const { id } = request.params as { id: string }
  const isAdmin = (session.user as { role?: string }).role === 'admin'
  const row = await loadOwnedProject(session.user.id, id, isAdmin)
  if (!row) return reply.code(404).send({ error: 'Project not found' })
  const doc = await readProjectDoc(row.ownerId, row.id)
  const media = await db.select().from(assets).where(eq(assets.projectId, id))
  const jobRows = await db.select().from(jobs).where(eq(jobs.projectId, id)).orderBy(desc(jobs.createdAt))
  return { project: row, doc, assets: media, jobs: jobRows }
})

app.patch('/api/projects/:id', async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  const { id } = request.params as { id: string }
  const row = await loadOwnedProject(session.user.id, id, false)
  if (!row) return reply.code(404).send({ error: 'Project not found' })
  const body = request.body as { title?: string; artist?: string; language?: string; doc?: unknown }
  if (body.title || body.artist || body.language) {
    await db.update(projects).set({
      title: body.title ?? row.title,
      artist: body.artist ?? row.artist,
      language: body.language ?? row.language,
      updatedAt: new Date(),
    }).where(eq(projects.id, id))
  }
  if (body.doc) {
    await writeProjectDoc(row.ownerId, id, body.doc as never)
    await db.update(lyricDocs).set({ lines: (body.doc as { lyrics: unknown }).lyrics, updatedAt: new Date() }).where(eq(lyricDocs.projectId, id))
  }
  await compileProject(row.ownerId, id)
  return { ok: true }
})

app.delete('/api/projects/:id', async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  const { id } = request.params as { id: string }
  const row = await loadOwnedProject(session.user.id, id, false)
  if (!row) return reply.code(404).send({ error: 'Project not found' })
  await db.delete(projects).where(eq(projects.id, id))
  await fsp.rm(projectDir(row.ownerId, id), { recursive: true, force: true })
  return { ok: true }
})

app.post('/api/projects/:id/assets', async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  const { id } = request.params as { id: string }
  const row = await loadOwnedProject(session.user.id, id, false)
  if (!row) return reply.code(404).send({ error: 'Project not found' })
  const file = await request.file()
  if (!file) return reply.code(400).send({ error: 'File required' })
  const mime = file.mimetype
  const kind = mime.startsWith('audio/') ? 'audio' : mime.startsWith('video/') ? 'clip' : mime.startsWith('image/') ? 'still' : null
  if (!kind) return reply.code(400).send({ error: 'Upload audio, image, or video' })
  const assetId = newId()
  const ext = path.extname(file.filename || '') || (kind === 'audio' ? '.wav' : kind === 'clip' ? '.mp4' : '.jpg')
  const folder = kind === 'audio' ? 'audio' : kind === 'clip' ? 'clips' : 'stills'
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
  if (kind === 'audio') {
    doc.audio = relPath
    await writeProjectDoc(row.ownerId, id, doc)
  }
  await db.update(projects).set({ updatedAt: new Date() }).where(eq(projects.id, id))
  return { id: assetId, kind, relPath }
})

app.put('/api/projects/:id/lyrics', async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  const { id } = request.params as { id: string }
  const row = await loadOwnedProject(session.user.id, id, false)
  if (!row) return reply.code(404).send({ error: 'Project not found' })
  const body = request.body as { text?: string; lines?: unknown }
  const doc = await readProjectDoc(row.ownerId, id)
  if (typeof body.text === 'string') {
    const { writeFile } = await import('node:fs/promises')
    await writeFile(path.join(projectDir(row.ownerId, id), 'lyrics/source.txt'), body.text)
    doc.lyrics = draftTimings(parseLyricText(body.text), doc.duration || 180)
  } else if (Array.isArray(body.lines)) {
    doc.lyrics = body.lines as never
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
  if (!['analyze', 'compile', 'export'].includes(type)) return reply.code(400).send({ error: 'Unknown job' })
  const row = await loadOwnedProject(session.user.id, id, false)
  if (!row) return reply.code(404).send({ error: 'Project not found' })
  const jobId = await enqueue(session.user.id, id, type)
  return { jobId }
})

app.get('/api/jobs/:id', async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  const { id } = request.params as { id: string }
  const [job] = await db.select().from(jobs).where(and(eq(jobs.id, id), eq(jobs.ownerId, session.user.id))).limit(1)
  if (!job) return reply.code(404).send({ error: 'Job not found' })
  return { job }
})

app.get('/media/:projectId/*', async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  const { projectId } = request.params as { projectId: string }
  const isAdmin = (session.user as { role?: string }).role === 'admin'
  const row = await loadOwnedProject(session.user.id, projectId, isAdmin)
  if (!row) return reply.code(404).send({ error: 'Not found' })
  const rel = (request.params as { '*': string })['*']
  const dir = projectDir(row.ownerId, row.id)
  const file = path.normalize(path.join(dir, rel))
  if (!file.startsWith(dir)) return reply.code(400).send({ error: 'Bad path' })
  if (!fs.existsSync(file)) return reply.code(404).send({ error: 'Missing file' })
  return reply.send(fs.createReadStream(file))
})

await fsp.mkdir(env.dataDir, { recursive: true })
await app.listen({ port: env.port, host: '0.0.0.0' })
