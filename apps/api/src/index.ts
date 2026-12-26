import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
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
import { changeSongVersion, createSongVersion, deleteSongVersion, listSongVersions, readVersionDoc, versionBlocker, versionFiles } from './lib/song-versions.js'
import { listFilmVersions, restoreFilmVersion } from './lib/versions.js'
import { getCreditBalance, requireCredits } from './lib/credits.js'
import { newId, slugify } from './lib/ids.js'
import { lyricsToText, parseLyricSheet, timeSheet } from './lib/lyrics.js'
import { readPeaks, writeSpectrum, PEAK_RATE } from './lib/audio-analysis.js'
import { applyPatch, parsePatch } from './lib/doc-patch.js'
import { exportFormatIds, jobTypes, type ExportFormatId, type ExportParams, type JobType, type ProjectDoc } from '@bsharp/shared'
import { blankDoc, editProjectDoc, ensureProjectDir, mediaReady, projectDir, readProjectDoc, readRevision, removeProjectFiles, RevisionConflict, writeProjectDoc } from './lib/project-fs.js'
import { applyTemplate, changeTemplate, createTemplate, deleteTemplate, listTemplates, startWithTemplate, updateTemplate } from './lib/style-templates.js'
import { requireAdmin, requireUser } from './lib/session.js'
import { agentRoutes } from './agent-routes.js'
import { HttpError } from './lib/errors.js'
import { MAX_UPLOAD, storeMedia } from './lib/media.js'
import { claimMediaFolder, claimMissingFolders } from './lib/media-folder.js'

// Signed file links are longer than the router's default of 100 characters.
const app = Fastify({ logger: true, routerOptions: { maxParamLength: 4000 } })

await app.register(cors, {
  origin: [env.clientOrigin, env.publicUrl],
  credentials: true,
})
await app.register(multipart, { limits: { fileSize: MAX_UPLOAD } })

app.setErrorHandler((error, request, reply) => {
  if (error instanceof HttpError) return reply.code(error.status).send({ error: error.message })
  if (error instanceof RevisionConflict) return reply.code(409).send({ error: error.message })
  request.log.error(error)
  return reply.send(error)
})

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

app.get('/api/projects', { config: { agent: true } }, async (request, reply) => {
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
    versions: sql<number>`(select count(*)::int from song_versions where song_versions.project_id = projects.id)`,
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

app.post('/api/projects', { config: { agent: true } }, async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  const body = (request.body || {}) as { title?: string; artist?: string; mediaFolder?: string; styleTemplateId?: string }
  const title = (body.title || '').trim().slice(0, 200) || 'Untitled karaoke'
  const artist = (body.artist || '').trim().slice(0, 200)
  const doc = blankDoc(title, artist, 'auto')
  const template = await startWithTemplate(session.user.id, doc, typeof body.styleTemplateId === 'string' ? body.styleTemplateId : undefined)
  const id = newId()
  const slug = `${slugify(title)}-${id.slice(0, 8)}`
  await db.insert(projects).values({ id, ownerId: session.user.id, title, artist, slug, language: 'auto' })
  try {
    await claimMediaFolder(id, title, typeof body.mediaFolder === 'string' ? body.mediaFolder : undefined)
  } catch (error) {
    await db.delete(projects).where(eq(projects.id, id))
    throw error
  }
  await writeProjectDoc(session.user.id, id, doc)
  // A lost logo file should not stop a new song.
  await template?.addLogo(id).catch((error) => request.log.error(error, 'The logo of the style template was not added'))
  await compileProject(session.user.id, id)
  return { id, slug, styleTemplate: template?.name || null }
})

app.get('/api/style-templates', { config: { agent: true } }, async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  return { templates: await listTemplates(session.user.id) }
})

/* A template's style always comes from a song. */
const sourceSong = async (session: { user: { id: string; role?: string | null } }, body: unknown) => {
  const row = await loadOwnedProject(session.user.id, String((body as { projectId?: unknown } | null)?.projectId || ''), isAdminUser(session))
  if (!row) throw new HttpError(404, 'Project not found')
  return row
}

app.post('/api/style-templates', async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  const id = await createTemplate(session.user.id, (request.body as { name?: unknown } | null)?.name, await sourceSong(session, request.body))
  return { id, templates: await listTemplates(session.user.id) }
})

app.put('/api/style-templates/:id/style', async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  await updateTemplate(session.user.id, (request.params as { id: string }).id, await sourceSong(session, request.body))
  return { templates: await listTemplates(session.user.id) }
})

app.patch('/api/style-templates/:id', async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  await changeTemplate(session.user.id, (request.params as { id: string }).id, (request.body || {}) as { name?: unknown; isDefault?: unknown })
  return { templates: await listTemplates(session.user.id) }
})

app.delete('/api/style-templates/:id', async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  await deleteTemplate(session.user.id, (request.params as { id: string }).id)
  return { templates: await listTemplates(session.user.id) }
})

app.post('/api/projects/:id/apply-template', { config: { agent: true } }, async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  const row = await loadOwnedProject(session.user.id, (request.params as { id: string }).id, isAdminUser(session))
  if (!row) return reply.code(404).send({ error: 'Project not found' })
  const wanted = (request.body as { styleTemplateId?: unknown } | null)?.styleTemplateId
  const applied = await applyTemplate(session.user.id, row, typeof wanted === 'string' ? wanted : undefined, basedOn(session, request.body))
  await compileProject(row.ownerId, row.id)
  return { ...applied, revision: await readRevision(row.id) }
})

const loadOwnedProject = async (userId: string, projectId: string, isAdmin: boolean) => {
  const [row] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1)
  if (!row) return null
  if (row.ownerId !== userId && !isAdmin) return null
  return row
}

const isAdminUser = (session: { user: { role?: string | null } }) => session.user.role === 'admin'

/* An agent must name the version it read, so it never overwrites work it has not seen. */
const basedOn = (session: { agent: unknown }, body: unknown) => {
  if (!session.agent) return undefined
  const revision = (body as { revision?: unknown } | null)?.revision
  if (typeof revision !== 'number') throw new HttpError(400, 'Send the revision you last read')
  return revision
}

app.get('/api/projects/:id', { config: { agent: true } }, async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  const { id } = request.params as { id: string }
  const isAdmin = (session.user as { role?: string }).role === 'admin'
  const row = await loadOwnedProject(session.user.id, id, isAdmin)
  if (!row) return reply.code(404).send({ error: 'Project not found' })
  const { doc, rows: media } = await hydrateProjectDoc(row.ownerId, row.id)
  const jobRows = await db.select().from(jobs).where(eq(jobs.projectId, id)).orderBy(desc(jobs.createdAt))
  return { project: row, doc, assets: media, jobs: jobRows, versions: await listSongVersions(id, doc, media) }
})

app.patch('/api/projects/:id', { config: { agent: true } }, async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  const { id } = request.params as { id: string }
  const row = await loadOwnedProject(session.user.id, id, isAdminUser(session))
  if (!row) return reply.code(404).send({ error: 'Project not found' })
  const parsed = parsePatch(request.body)
  if ('error' in parsed) return reply.code(400).send({ error: `Could not save ${parsed.error}` })
  if (session.agent && parsed.patch.filmSource === 'ai') return reply.code(403).send({ error: 'Agents cannot use the AI film' })
  await editProjectDoc(row.ownerId, id, (doc) => { applyPatch(doc, parsed.patch) }, basedOn(session, request.body))
  await compileProject(row.ownerId, id)
  return { ok: true, revision: await readRevision(id) }
})

app.delete('/api/projects/:id', async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  const { id } = request.params as { id: string }
  const row = await loadOwnedProject(session.user.id, id, isAdminUser(session))
  if (!row) return reply.code(404).send({ error: 'Project not found' })
  if (env.assetsInMedia) await mediaReady()
  await db.delete(projects).where(eq(projects.id, id))
  await removeProjectFiles(row.ownerId, id, row.mediaFolder)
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
  const roleField = file.fields.role
  const role = roleField && 'value' in roleField ? String(roleField.value) : ''
  const versionField = file.fields.version
  const versionId = versionField && 'value' in versionField ? String(versionField.value) : undefined
  return storeMedia(row, { stream: file.file, isCut: () => file.file.truncated, filename: file.filename || '', mimetype: file.mimetype, role, versionId })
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
  await editProjectDoc(row.ownerId, id, (doc) => {
    doc.shots = doc.shots.map((shot) => (shot.plate === assetId ? { ...shot, plate: '' } : shot))
  })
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

/* A cheap check the open studio makes, to pick up what an agent changed. */
app.get('/api/projects/:id/pulse', { logLevel: 'warn' }, async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  const { id } = request.params as { id: string }
  const row = await loadOwnedProject(session.user.id, id, isAdminUser(session))
  if (!row) return reply.code(404).send({ error: 'Project not found' })
  const open = await db.select({ id: jobs.id }).from(jobs).where(and(eq(jobs.projectId, id), inArray(jobs.status, ['queued', 'running'])))
  return { revision: row.revision, jobs: open.map((job) => job.id) }
})

app.post('/api/projects/:id/song-versions', { config: { agent: true } }, async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  const { id } = request.params as { id: string }
  const row = await loadOwnedProject(session.user.id, id, isAdminUser(session))
  if (!row) return reply.code(404).send({ error: 'Project not found' })
  return { id: await createSongVersion(id, (request.body as { subtitle?: unknown } | null)?.subtitle) }
})

app.patch('/api/projects/:id/song-versions/:versionId', { config: { agent: true } }, async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  const { id, versionId } = request.params as { id: string; versionId: string }
  const row = await loadOwnedProject(session.user.id, id, isAdminUser(session))
  if (!row) return reply.code(404).send({ error: 'Project not found' })
  const { subtitle, stillFits } = (request.body || {}) as { subtitle?: unknown; stillFits?: unknown }
  // Only the owner can say by ear that old audio still fits a changed master.
  await changeSongVersion(row, versionId, session.agent ? { subtitle } : { subtitle, stillFits })
  return { ok: true }
})

app.delete('/api/projects/:id/song-versions/:versionId', async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  const { id, versionId } = request.params as { id: string; versionId: string }
  const row = await loadOwnedProject(session.user.id, id, isAdminUser(session))
  if (!row) return reply.code(404).send({ error: 'Project not found' })
  const open = await db.select({ id: jobs.id }).from(jobs).where(and(eq(jobs.projectId, id), inArray(jobs.status, ['queued', 'running']), sql`${jobs.params}->>'versionId' = ${versionId}`))
  if (open.length) return reply.code(409).send({ error: 'This version is being exported. Cancel that first.' })
  await deleteSongVersion(row, versionId)
  return { ok: true }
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

const enqueue = async (ownerId: string, projectId: string, type: JobType, agent = false, params: (ExportParams & { times?: number[] }) | null = null) => {
  // Each preview asks for its own moments, so it never shares a job. Each version and each format exports on its own.
  const [open] = await db.select().from(jobs)
    .where(and(eq(jobs.projectId, projectId), eq(jobs.type, type), sql`coalesce(${jobs.params}->>'versionId', '') = ${params?.versionId || ''}`, sql`coalesce(${jobs.params}->>'format', '') = ${params?.format || ''}`, inArray(jobs.status, ['queued', 'running']), sql`${jobs.updatedAt} > now() - interval '10 minutes'`)).limit(1)
  if (open && type !== 'preview') return open.id
  const id = newId()
  await db.insert(jobs).values({ id, projectId, ownerId, type, status: 'queued', agent, params })
  return id
}

/* Paste in, singable lines out. The rules run at once, then the worker lets the AI refine them
   (when asked) and matches every word to the vocal stem. */
app.post('/api/projects/:id/lyrics/parse', { config: { agent: true } }, async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  const { id } = request.params as { id: string }
  const row = await loadOwnedProject(session.user.id, id, isAdminUser(session))
  if (!row) return reply.code(404).send({ error: 'Project not found' })
  const body = (request.body || {}) as { text?: string; ai?: boolean }
  const text = String(body.text || '').slice(0, 60000)
  const sheet = parseLyricSheet(text)
  if (!sheet.length) return reply.code(400).send({ error: 'No sung lines found in that text' })
  const ai = Boolean(body.ai && env.xaiApiKey && !session.agent)
  if (ai) {
    try {
      await requireCredits(row.ownerId)
    } catch (error) {
      return reply.code(402).send({ error: error instanceof Error ? error.message : 'No AI credits remaining this month' })
    }
  }
  const doc = await editProjectDoc(row.ownerId, id, (current) => {
    current.lyrics = timeSheet(sheet, current.duration)
  }, basedOn(session, request.body))
  const dir = await ensureProjectDir(row.ownerId, id)
  await fsp.writeFile(path.join(dir, 'lyrics/raw.txt'), text)
  await fsp.writeFile(path.join(dir, 'lyrics/parse.json'), JSON.stringify({ ai }))
  await fsp.writeFile(path.join(dir, 'lyrics/source.txt'), lyricsToText(doc.lyrics))
  await db.update(lyricDocs).set({ source: 'pasted' }).where(eq(lyricDocs.projectId, id))
  await compileProject(row.ownerId, id)
  const jobId = ai || doc.vocalStem ? await enqueue(row.ownerId, id, 'parse', Boolean(session.agent)) : null
  return { lyrics: doc.lyrics, jobId, revision: await readRevision(id) }
})

/* The AI director runs code it wrote on this computer and spends credits, so agents may not start it. */
const agentJobs: JobType[] = ['separate', 'transcribe', 'align', 'preview', 'export']

app.post('/api/projects/:id/jobs/:type', { config: { agent: true } }, async (request, reply) => {
  const session = await requireUser(request, reply)
  if (!session) return
  const { id, type } = request.params as { id: string; type: JobType }
  if (!jobTypes.includes(type)) return reply.code(400).send({ error: 'Unknown job' })
  if (session.agent && !agentJobs.includes(type)) return reply.code(403).send({ error: 'Agents cannot start this job' })
  const row = await loadOwnedProject(session.user.id, id, isAdminUser(session))
  if (!row) return reply.code(404).send({ error: 'Project not found' })
  let doc: ProjectDoc = await readProjectDoc(row.ownerId, id)
  const wanted = (request.body as { versionId?: unknown } | null)?.versionId
  const versionId = (type === 'export' || type === 'preview') && typeof wanted === 'string' && wanted ? wanted : undefined
  if (versionId) {
    const chosen = await readVersionDoc(row, versionId)
    const blocker = versionBlocker(chosen.version)
    if (blocker) return reply.code(400).send({ error: blocker })
    doc = chosen.doc
  }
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
  let params: (ExportParams & { times?: number[] }) | null = versionId ? { versionId } : null
  if (type === 'export') {
    const format = (request.body as { format?: unknown } | null)?.format ?? '1080p'
    if (!exportFormatIds.includes(format as ExportFormatId)) return reply.code(400).send({ error: `The format must be one of ${exportFormatIds.join(', ')}` })
    const fast = (request.body as { fast?: unknown } | null)?.fast === true
    params = { ...params, format: format as ExportFormatId, ...(fast ? { fast } : {}) }
  }
  if (type === 'preview') {
    if (!doc.audio) return reply.code(400).send({ error: 'Add a backing track first' })
    const times = (request.body as { times?: unknown } | null)?.times
    if (!Array.isArray(times) || !times.length || times.length > 6 || !times.every((time) => typeof time === 'number' && time >= 0 && time <= doc.duration)) {
      return reply.code(400).send({ error: `Pick 1 to 6 times between 0 and ${Math.floor(doc.duration)} seconds` })
    }
    params = { ...params, times }
  } else if (type !== 'export') {
    const expected = basedOn(session, request.body)
    if (expected !== undefined && expected !== await readRevision(id)) throw new RevisionConflict()
  }
  return { jobId: await enqueue(row.ownerId, id, type, Boolean(session.agent), params) }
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

app.get('/api/jobs/:id', { config: { agent: true } }, async (request, reply) => {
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
  if (rel === 'karaoke.html' || rel === 'sing-along.js' || rel === 'film-runtime.js' || rel === 'film.js' || rel === 'project-data.js' || rel === 'spectrum.js' || rel === 'equalizer.js' || rel === 'mascots.js') {
    const projectFile = path.join(projectDir(row.ownerId, row.id), rel)
    const missingCompiledFile = !fs.existsSync(projectFile) || (rel === 'karaoke.html' && !fs.existsSync(path.join(projectDir(row.ownerId, row.id), 'project-data.js')))
    if (missingCompiledFile || rel === 'karaoke.html') await compileProject(row.ownerId, row.id)
    if (fs.existsSync(projectFile)) return sendFile(request, reply, projectFile)
    return reply.code(404).send({ error: 'Missing file' })
  }
  const dir = projectDir(row.ownerId, row.id)
  // The studio asks for a version's spectrum when it switches to that version.
  const version = rel.match(/^spectrum\.([\w-]+)\.js$/)?.[1]
  if (version) await writeSpectrum(dir, (await readVersionDoc(row, version)).doc.audio, versionFiles(version).spectrum)
  const file = path.normalize(path.join(dir, rel))
  if (!file.startsWith(dir + path.sep)) return reply.code(400).send({ error: 'Bad path' })
  if (!fs.existsSync(file)) return reply.code(404).send({ error: 'Missing file' })
  return sendFile(request, reply, file)
})

await app.register(agentRoutes)
await claimMissingFolders().catch((error) => console.error('The media folder is not ready:', error instanceof Error ? error.message : error))
await fsp.mkdir(env.dataDir, { recursive: true })
await app.listen({ port: env.port, host: '0.0.0.0' })
