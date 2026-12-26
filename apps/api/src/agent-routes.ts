import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { Transform, type Readable } from 'node:stream'
import type { FastifyInstance } from 'fastify'
import { and, desc, eq } from 'drizzle-orm'
import { db } from './db/client.js'
import { agentKeys, assets, jobs, projects } from './db/schema.js'
import { createAgentKey, readLink, signLink } from './lib/agents.js'
import { HttpError } from './lib/errors.js'
import { newId, slugify } from './lib/ids.js'
import { MAX_UPLOAD, TOO_LARGE, mimeOf, storeMedia } from './lib/media.js'
import { addFromMedia, listMedia, readMediaText, roleTypes } from './lib/media-folder.js'
import { projectDir, readProjectDoc } from './lib/project-fs.js'
import { loadSongVersion } from './lib/song-versions.js'
import { requireUser } from './lib/session.js'

const HOUR = 60 * 60 * 1000
const usedUploads = new Set<string>()

export const agentRoutes = async (app: FastifyInstance) => {
  // Uploads arrive as the plain file, whatever type the sender names.
  app.removeAllContentTypeParsers()
  app.addContentTypeParser('application/json', { parseAs: 'string' }, app.getDefaultJsonParser('error', 'error'))
  app.addContentTypeParser('*', (_request, payload, done) => done(null, payload))

  app.get('/api/agent/keys', async (request, reply) => {
    const session = await requireUser(request, reply)
    if (!session) return
    const keys = await db.select({ id: agentKeys.id, name: agentKeys.name, createdAt: agentKeys.createdAt, lastUsedAt: agentKeys.lastUsedAt })
      .from(agentKeys).where(eq(agentKeys.userId, session.user.id)).orderBy(desc(agentKeys.createdAt))
    return { keys }
  })

  app.post('/api/agent/keys', async (request, reply) => {
    const session = await requireUser(request, reply)
    if (!session) return
    const name = String((request.body as { name?: unknown } | null)?.name || '').trim().slice(0, 60)
    if (!name) throw new HttpError(400, 'Give the key a name')
    return createAgentKey(session.user.id, name)
  })

  app.delete('/api/agent/keys/:id', async (request, reply) => {
    const session = await requireUser(request, reply)
    if (!session) return
    const { id } = request.params as { id: string }
    await db.delete(agentKeys).where(and(eq(agentKeys.id, id), eq(agentKeys.userId, session.user.id)))
    return { ok: true }
  })

  app.get('/api/agent/ping', { config: { agent: true } }, async (request, reply) => {
    const session = await requireUser(request, reply)
    if (!session) return
    return { ok: true, agent: session.agent?.name || null }
  })

  app.post('/api/projects/:id/links', { config: { agent: true } }, async (request, reply) => {
    const session = await requireUser(request, reply)
    if (!session) return
    if (!session.agent) throw new HttpError(403, 'Links are for agents')
    const { id } = request.params as { id: string }
    const [row] = await db.select().from(projects).where(and(eq(projects.id, id), eq(projects.ownerId, session.user.id))).limit(1)
    if (!row) throw new HttpError(404, 'Project not found')
    const body = (request.body || {}) as { filename?: unknown; role?: unknown; jobId?: unknown; versionId?: unknown; audio?: unknown }
    const base = { agent: session.agent.id, project: id }

    if (body.jobId) {
      const [job] = await db.select().from(jobs).where(and(eq(jobs.id, String(body.jobId)), eq(jobs.projectId, id), eq(jobs.status, 'done'))).limit(1)
      if (!job?.resultPath) throw new HttpError(404, 'That job has no finished file')
      const expires = Date.now() + 24 * HOUR
      const { versionId } = (job.params || {}) as { versionId?: string }
      const version = versionId ? await loadSongVersion(id, versionId).catch(() => null) : null
      const name = [row.title, version?.subtitle].filter((part) => part).map((part) => slugify(part as string)).join('-')
      const files = job.type === 'preview'
        ? (job.params as { times: number[] }).times.map((_, n) => ({ path: `${job.resultPath}/${n}.jpg`, name: `${name}-${n + 1}.jpg` }))
        : [{ path: job.resultPath, name: `${name}${path.extname(job.resultPath)}` }]
      return { expires, tokens: files.map((file) => signLink({ ...base, expires, kind: 'download', ...file })) }
    }

    // The master's own tracks, so an agent can make other keys from them.
    if (body.audio) {
      const doc = await readProjectDoc(row.ownerId, id)
      const rel = body.audio === 'vocal' ? doc.vocalStem : doc.audio
      const [asset] = rel ? await db.select().from(assets).where(and(eq(assets.projectId, id), eq(assets.relPath, rel))).limit(1) : []
      if (!asset) throw new HttpError(404, `This song has no ${body.audio === 'vocal' ? 'vocal' : 'backing track'} yet`)
      const expires = Date.now() + 24 * HOUR
      const name = `${slugify(row.title) || 'karaoke'}-${body.audio === 'vocal' ? 'vocal' : 'backing'}${path.extname(asset.relPath)}`
      return { expires, tokens: [signLink({ ...base, expires, kind: 'download', path: asset.relPath, name })], bytes: asset.bytes, seconds: doc.duration }
    }

    const role = String(body.role || '')
    const filename = path.basename(String(body.filename || '')).slice(0, 200)
    if (!roleTypes[role]) throw new HttpError(400, 'Unknown role')
    if (!roleTypes[role].test(mimeOf(filename))) throw new HttpError(400, `${filename || 'That file'} cannot be used as ${role}. Check the file extension.`)
    const version = body.versionId ? (await loadSongVersion(id, String(body.versionId))).id : undefined
    if (version && role !== 'vocal' && role !== 'instrumental') throw new HttpError(400, 'A version only takes its own backing track and vocal')
    const expires = Date.now() + HOUR
    return { expires, tokens: [signLink({ ...base, expires, kind: 'upload', id: newId(), role, filename, version })] }
  })

  app.get('/api/media', { config: { agent: true } }, async (request, reply) => {
    const session = await requireUser(request, reply)
    if (!session) return
    return listMedia(session.user.id)
  })

  app.post('/api/media/text', { config: { agent: true } }, async (request, reply) => {
    const session = await requireUser(request, reply)
    if (!session) return
    return { text: await readMediaText(session.user.id, String((request.body as { path?: unknown } | null)?.path || '')) }
  })

  app.post('/api/projects/:id/media', { config: { agent: true } }, async (request, reply) => {
    const session = await requireUser(request, reply)
    if (!session) return
    const { id } = request.params as { id: string }
    const [row] = await db.select().from(projects).where(and(eq(projects.id, id), eq(projects.ownerId, session.user.id))).limit(1)
    if (!row) throw new HttpError(404, 'Project not found')
    const body = (request.body || {}) as { path?: unknown; role?: unknown; versionId?: unknown }
    return addFromMedia(row, String(body.path || ''), String(body.role || ''), body.versionId ? String(body.versionId) : undefined)
  })

  const openLink = async (token: string, kind: 'upload' | 'download') => {
    const link = await readLink(token).catch(() => null)
    if (!link || link.kind !== kind) throw new HttpError(403, 'This link is not valid or has expired. Ask for a new one.')
    const [row] = await db.select().from(projects).where(eq(projects.id, link.project)).limit(1)
    if (!row) throw new HttpError(404, 'Project not found')
    return { link, row }
  }

  // The token is the permission, so keep it out of the log.
  app.put('/api/agent/files/:token', { logLevel: 'error', bodyLimit: MAX_UPLOAD }, async (request) => {
    const { link, row } = await openLink((request.params as { token: string }).token, 'upload')
    if (link.kind !== 'upload') return
    if (usedUploads.has(link.id)) throw new HttpError(409, 'This upload link was already used. Ask for a new one.')
    if (!request.body) throw new HttpError(400, 'Send the file as the request body')
    usedUploads.add(link.id)
    let size = 0
    const limit = new Transform({
      transform(chunk: Buffer, _encoding, done) {
        size += chunk.length
        done(size > MAX_UPLOAD ? new HttpError(413, `That file ${TOO_LARGE}`) : null, chunk)
      },
    })
    const body = request.body as Readable
    body.on('error', (error) => limit.destroy(error))
    try {
      const saved = await storeMedia(row, { stream: body.pipe(limit), isCut: () => false, filename: link.filename, mimetype: '', role: link.role, versionId: link.version })
      return { ok: true, asset_id: saved.id, role: link.role, bytes: size }
    } catch (error) {
      usedUploads.delete(link.id)
      throw error
    }
  })

  app.get('/api/agent/files/:token', { logLevel: 'error' }, async (request, reply) => {
    const { link, row } = await openLink((request.params as { token: string }).token, 'download')
    if (link.kind !== 'download') return
    const file = path.join(projectDir(row.ownerId, row.id), link.path)
    const stat = await fsp.stat(file).catch(() => null)
    if (!stat) throw new HttpError(404, 'That file is no longer there')
    const mime = mimeOf(file) || 'application/octet-stream'
    reply.header('Content-Length', stat.size)
    reply.header('Content-Disposition', `${mime.startsWith('image/') ? 'inline' : 'attachment'}; filename="${link.name}"`)
    return reply.type(mime).send(fs.createReadStream(file))
  })
}
