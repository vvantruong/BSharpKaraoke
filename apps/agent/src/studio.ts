import type { DocPatch, JobType, ProjectDoc, SongVersion, StyleTemplate } from '@bsharp/shared'
import { env } from './env.js'

export type Asset = { id: string; kind: string; originalName: string; durationMs: number | null }
export type Job = { id: string; projectId: string; type: JobType; status: string; progress: number; error: string | null; resultPath: string | null; params: unknown; createdAt: string; updatedAt: string }
export type Song = { project: { id: string; revision: number; updatedAt: string; mediaFolder: string | null }; doc: ProjectDoc; assets: Asset[]; jobs: Job[]; versions: SongVersion[] }
type Links = { expires: number; tokens: string[] }

/* The studio's own API, called with the agent's key. The API decides what the key may do. */
export const studioFor = (key: string) => {
  const call = async <T>(method: string, url: string, body?: unknown): Promise<T> => {
    const response = await fetch(`${env.apiUrl}${url}`, {
      method,
      headers: { Authorization: `Bearer ${key}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    }).catch(() => { throw new Error('The karaoke studio is not running') })
    const data = await response.json().catch(() => ({})) as { error?: string }
    if (!response.ok) throw new Error(data.error || `The studio refused this (${response.status})`)
    return data as T
  }
  const at = (id: string) => `/api/projects/${encodeURIComponent(id)}`
  return {
    songs: () => call<{ projects: { id: string; title: string; artist: string; durationMs: number; lines: number; exported: boolean; versions: number; updatedAt: string }[] }>('GET', '/api/projects'),
    create: (title: string, artist: string, mediaFolder?: string, styleTemplateId?: string) => call<{ id: string; styleTemplate: string | null }>('POST', '/api/projects', { title, artist, mediaFolder, styleTemplateId }),
    templates: async () => (await call<{ templates: StyleTemplate[] }>('GET', '/api/style-templates')).templates,
    applyTemplate: (id: string, revision: number, styleTemplateId?: string) => call<{ name: string; revision: number; logoMissing: boolean }>('POST', `${at(id)}/apply-template`, { revision, styleTemplateId }),
    media: () => call<Record<string, unknown>>('GET', '/api/media'),
    mediaText: (path: string) => call<{ text: string }>('POST', '/api/media/text', { path }),
    addMedia: (id: string, path: string, role: string, versionId?: string) => call<{ id: string }>('POST', `${at(id)}/media`, { path, role, versionId }),
    song: (id: string) => call<Song>('GET', at(id)),
    save: (id: string, revision: number, patch: DocPatch) => call<{ revision: number }>('PATCH', at(id), { ...patch, revision }),
    lyrics: (id: string, revision: number, text: string) => call<{ jobId: string | null; revision: number; lyrics: ProjectDoc['lyrics'] }>('POST', `${at(id)}/lyrics/parse`, { text, revision }),
    start: (id: string, type: JobType, body: { revision?: number; times?: number[]; versionId?: string; format?: string } = {}) => call<{ jobId: string }>('POST', `${at(id)}/jobs/${type}`, body),
    job: async (id: string) => (await call<{ job: Job }>('GET', `/api/jobs/${encodeURIComponent(id)}`)).job,
    uploadLink: (id: string, filename: string, role: string, versionId?: string) => call<Links>('POST', `${at(id)}/links`, { filename, role, versionId }),
    audioLink: (id: string, audio: 'vocal' | 'instrumental') => call<Links & { bytes: number; seconds: number }>('POST', `${at(id)}/links`, { audio }),
    addVersion: (id: string, subtitle: string) => call<{ id: string }>('POST', `${at(id)}/song-versions`, { subtitle }),
    renameVersion: (id: string, version: string, subtitle: string) => call<{ ok: true }>('PATCH', `${at(id)}/song-versions/${encodeURIComponent(version)}`, { subtitle }),
    fileLinks: (id: string, jobId: string) => call<Links>('POST', `${at(id)}/links`, { jobId }),
    picture: async (token: string) => {
      const response = await fetch(`${env.apiUrl}/api/agent/files/${token}`)
      if (!response.ok) throw new Error('A preview frame could not be read')
      return Buffer.from(await response.arrayBuffer()).toString('base64')
    },
  }
}

export type Studio = ReturnType<typeof studioFor>

/* 'bad-key' and 'offline' need different answers, or an agent would drop a good key when the studio is closed. */
export const checkKey = async (key: string): Promise<'ok' | 'bad-key' | 'offline'> => {
  if (!key.startsWith('bsk_')) return 'bad-key'
  const response = await fetch(`${env.apiUrl}/api/agent/ping`, { headers: { Authorization: `Bearer ${key}` } }).catch(() => null)
  if (!response || response.status >= 500) return 'offline'
  return response.ok ? 'ok' : 'bad-key'
}

export const fileUrl = (token: string) => `${env.publicUrl}/files/${token}`
