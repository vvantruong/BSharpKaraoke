import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { defaultBackdrop, defaultBar, defaultEqualizer, defaultPalette, defaultWatermark, withVersion, type DocPatch, type EditableKey, type ExportFormatId, type ExportParams, type JobType, type ProjectDoc, type SongVersion } from '@bsharp/shared'
import { api, upload } from '@/lib/api'
import { autoScenes } from './scenes'

export type Asset = { id: string; kind: string; relPath: string; originalName: string; durationMs: number | null }
export type Job = { id: string; type: JobType; status: string; progress: number; error?: string | null; resultPath?: string | null; params?: ExportParams | null; creditsUsed?: number; createdAt: string; updatedAt: string }
type ProjectResponse = { project: { id: string; revision: number }; doc: ProjectDoc; assets: Asset[]; jobs: Job[]; versions: SongVersion[] }
export type Role = 'vocal' | 'instrumental' | 'song' | 'media' | 'logo'
export type Upload = { key: string; name: string; role: Role; ratio: number }
export type SaveState = 'saved' | 'saving' | 'failed'

const lyricJobs: JobType[] = ['parse', 'align', 'transcribe', 'produce', 'separate', 'build']

const withDefaults = (doc: ProjectDoc): ProjectDoc => ({
  ...doc,
  templateId: doc.templateId || 'cinematic',
  lyricStyle: doc.lyricStyle || 'bounce-ball',
  lyricFont: doc.lyricFont || 'sans',
  lyricScale: doc.lyricScale || 1,
  lyricPosition: doc.lyricPosition || 'bottom',
  lyricDust: doc.lyricDust || 'dust',
  leadIn: doc.leadIn || 'bar',
  equalizer: { ...defaultEqualizer, ...doc.equalizer },
  backdrop: { ...defaultBackdrop, ...doc.backdrop },
  subtitle: doc.subtitle || '',
  credits: doc.credits || '',
  watermark: { ...defaultWatermark, ...doc.watermark },
  // A bar without a name never had the flame, so songs from before keep it that way.
  bar: { ...defaultBar, ...(doc.brand ? {} : { mascot: 'none' as const }), ...doc.bar },
  palette: { ...defaultPalette, ...doc.palette },
  hideTitle: Boolean(doc.hideTitle),
  titleTime: doc.titleTime || null,
  filmSource: doc.filmSource || (doc.produced ? 'ai' : 'studio'),
})

const isLive = (job: Job) => (job.status === 'queued' || job.status === 'running') && Date.now() - Date.parse(job.updatedAt) < 10 * 60 * 1000

export const useStudio = (id: string) => {
  const queryClient = useQueryClient()
  const query = useQuery({ queryKey: ['project', id], queryFn: () => api<ProjectResponse>(`/api/projects/${id}`), staleTime: Infinity, refetchOnWindowFocus: false })
  const [doc, setDocState] = useState<ProjectDoc | null>(null)
  const [assets, setAssets] = useState<Asset[]>([])
  const [jobs, setJobs] = useState<Job[]>([])
  const [versions, setVersions] = useState<SongVersion[]>([])
  const [versionId, setVersionId] = useState('')
  const [uploads, setUploads] = useState<Upload[]>([])
  const [saveState, setSaveState] = useState<SaveState>('saved')
  const [notice, setNotice] = useState<{ text: string; bad: boolean } | null>(null)
  const [stamps, setStamps] = useState({ undo: 0, redo: 0 })
  const docRef = useRef<ProjectDoc | null>(null)
  const assetsRef = useRef<Asset[]>([])
  const dirty = useRef(new Set<EditableKey>())
  const saving = useRef<Promise<void> | null>(null)
  const timer = useRef(0)
  const past = useRef<ProjectDoc[]>([])
  const future = useRef<ProjectDoc[]>([])
  const lastMerge = useRef({ key: '', at: 0 })
  const alive = useRef(true)
  const revision = useRef(0)
  const openId = useRef('')
  openId.current = versionId
  // Subtitles typed but not saved yet, by version.
  const names = useRef(new Map<string, string>())

  const say = useCallback((text: string, bad = false) => setNotice({ text, bad }), [])

  const setDoc = useCallback((next: ProjectDoc) => {
    docRef.current = next
    setDocState(next)
  }, [])
  const countHistory = () => setStamps({ undo: past.current.length, redo: future.current.length })

  const saveNames = useCallback(async () => {
    for (const [version, subtitle] of [...names.current]) {
      // An empty box is someone still typing.
      if (!subtitle.trim()) continue
      setSaveState('saving')
      try {
        await api(`/api/projects/${id}/song-versions/${version}`, { method: 'PATCH', body: JSON.stringify({ subtitle }) })
      } catch (error) {
        setSaveState('failed')
        say(`The subtitle is not saved. ${(error as Error).message}`, true)
        throw error
      }
      if (names.current.get(version) === subtitle) names.current.delete(version)
      if (!dirty.current.size) setSaveState('saved')
    }
  }, [id, say])

  const flush = useCallback(async (): Promise<void> => {
    window.clearTimeout(timer.current)
    if (saving.current) await saving.current.catch(() => undefined)
    if (names.current.size) await saveNames()
    if (!dirty.current.size || !docRef.current) return
    const keys = [...dirty.current]
    dirty.current.clear()
    const patch: DocPatch = {}
    keys.forEach((key) => Object.assign(patch, { [key]: docRef.current?.[key] }))
    if (patch.title !== undefined && !patch.title.trim()) patch.title = 'Untitled karaoke'
    setSaveState('saving')
    const run = api<{ revision: number }>(`/api/projects/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }).then((saved) => {
      // A bigger jump means an agent saved in between, so leave it for the next check to load.
      if (saved.revision === revision.current + 1) revision.current = saved.revision
      if (!dirty.current.size) setSaveState('saved')
    }, (error: Error) => {
      keys.forEach((key) => dirty.current.add(key))
      setSaveState('failed')
      say(`Your last change is not saved. ${error.message}`, true)
      throw error
    }).finally(() => { saving.current = null })
    saving.current = run
    return run
  }, [id, saveNames, say])

  const queueSave = useCallback(() => {
    setSaveState('saving')
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => { flush().catch(() => undefined) }, 600)
  }, [flush])

  /* merge: edits with the same key within a second count as one undo step. */
  const change = useCallback((patch: DocPatch, merge = '') => {
    const current = docRef.current
    // A version shares everything with the original, so shared settings only change there.
    if (!current || openId.current) return
    const now = Date.now()
    if (!merge || lastMerge.current.key !== merge || now - lastMerge.current.at > 1000) {
      past.current = [...past.current.slice(-99), current]
      future.current = []
    }
    lastMerge.current = { key: merge, at: now }
    Object.keys(patch).forEach((key) => dirty.current.add(key as EditableKey))
    setDoc({ ...current, ...patch })
    countHistory()
    queueSave()
  }, [queueSave, setDoc])

  const travel = useCallback((from: typeof past, to: typeof past) => {
    if (openId.current) return
    const target = from.current.pop()
    const current = docRef.current
    if (!target || !current) return
    to.current.push(current)
    lastMerge.current = { key: '', at: 0 }
    const editable = ['title', 'artist', 'subtitle', 'credits', 'language', 'templateId', 'lyricStyle', 'lyricFont', 'lyricScale', 'lyricPosition', 'lyricDust', 'leadIn', 'equalizer', 'instructions', 'brand', 'bar', 'watermark', 'backdrop', 'palette', 'hideTitle', 'titleTime', 'shots', 'lyrics'] as const
    const next = { ...current }
    editable.forEach((key) => {
      if (target[key] === current[key]) return
      Object.assign(next, { [key]: target[key] })
      dirty.current.add(key)
    })
    setDoc(next)
    countHistory()
    queueSave()
  }, [queueSave, setDoc])
  const undo = useCallback(() => travel(past, future), [travel])
  const redo = useCallback(() => travel(future, past), [travel])

  const adopt = useCallback((data: ProjectResponse) => {
    revision.current = data.project.revision
    const current = docRef.current
    const next = withDefaults(data.doc)
    if (current) {
      dirty.current.forEach((key) => Object.assign(next, { [key]: current[key] }))
      if (JSON.stringify(next.lyrics) !== JSON.stringify(current.lyrics) || JSON.stringify(next.shots) !== JSON.stringify(current.shots)) {
        past.current = [...past.current.slice(-99), current]
        future.current = []
        countHistory()
      }
    }
    setDoc(next)
    assetsRef.current = data.assets.filter((asset) => asset.kind === 'still' || asset.kind === 'clip')
    setAssets(data.assets)
    setJobs(data.jobs)
    setVersions(data.versions.map((version) => ({ ...version, subtitle: names.current.get(version.id) ?? version.subtitle })))
    if (openId.current && !data.versions.some((version) => version.id === openId.current)) setVersionId('')
  }, [setDoc])

  const reload = useCallback(async () => {
    const data = await api<ProjectResponse>(`/api/projects/${id}`)
    if (alive.current) adopt(data)
  }, [adopt, id])

  /* Restyle this song with a style template, as one undo step. */
  const applyTemplate = useCallback(async (styleTemplateId: string) => {
    if (openId.current) return
    await flush()
    const before = docRef.current
    const { name, logoMissing } = await api<{ name: string; logoMissing: boolean }>(`/api/projects/${id}/apply-template`, { method: 'POST', body: JSON.stringify({ styleTemplateId }) })
    if (before) {
      past.current = [...past.current.slice(-99), before]
      future.current = []
      lastMerge.current = { key: '', at: 0 }
      countHistory()
    }
    await reload()
    say(logoMissing ? `This song now has the style ${name}. The saved logo could not be found, so the logo did not change.` : `This song now has the style ${name}`)
  }, [flush, id, reload, say])

  const watching = useRef(new Set<string>())
  const watch = useCallback((jobId: string) => {
    if (watching.current.has(jobId)) return
    watching.current.add(jobId)
    const poll = async () => {
      if (!alive.current) return
      let job: Job
      try {
        job = (await api<{ job: Job }>(`/api/jobs/${jobId}`)).job
      } catch {
        window.setTimeout(poll, 2500)
        return
      }
      if (!alive.current) return
      setJobs((list) => (list.some((item) => item.id === jobId) ? list.map((item) => (item.id === jobId ? job : item)) : [job, ...list]))
      if (job.status === 'queued' || job.status === 'running') {
        window.setTimeout(poll, 700)
        return
      }
      watching.current.delete(jobId)
      if (job.status === 'error') say(job.error || 'That did not finish. Try again.', true)
      if (job.type === 'preview') return
      if (job.status === 'done' && job.type !== 'export') say({
        parse: 'Lyrics are ready', align: 'Every word is matched to the vocal', transcribe: 'Lyrics written down and synced', separate: 'Your song is split into stems', produce: 'The AI film is ready',
      }[job.type as string] || 'Done')
      await reload().catch(() => undefined)
      queryClient.invalidateQueries({ queryKey: ['credits'] })
      queryClient.invalidateQueries({ queryKey: ['versions', id] })
    }
    poll()
  }, [id, queryClient, reload, say])

  const startJob = useCallback(async (type: JobType, version = '', format?: ExportFormatId, fast = false) => {
    try {
      await flush()
      const { jobId } = await api<{ jobId: string }>(`/api/projects/${id}/jobs/${type}`, { method: 'POST', ...(version || format ? { body: JSON.stringify({ versionId: version || undefined, format, fast: fast || undefined }) } : {}) })
      watch(jobId)
    } catch (error) {
      say((error as Error).message, true)
    }
  }, [flush, id, say, watch])

  const cancelJob = useCallback(async (jobId: string) => {
    await api(`/api/jobs/${jobId}/cancel`, { method: 'POST' }).catch((error: Error) => say(error.message, true))
  }, [say])

  const parseLyrics = useCallback(async (text: string, ai: boolean) => {
    try {
      await flush()
      const { jobId } = await api<{ jobId: string | null }>(`/api/projects/${id}/lyrics/parse`, { method: 'POST', body: JSON.stringify({ text, ai }) })
      await reload()
      if (jobId) watch(jobId)
      return true
    } catch (error) {
      say((error as Error).message, true)
      return false
    }
  }, [flush, id, reload, say, watch])

  const addFiles = useCallback(async (files: File[], role: Role) => {
    const version = openId.current
    if (!files.length || (version && role !== 'instrumental' && role !== 'vocal')) return
    await flush().catch(() => undefined)
    const added: string[] = []
    for (const file of files) {
      const key = `${file.name}-${Math.random()}`
      setUploads((list) => [...list, { key, name: file.name, role, ratio: 0 }])
      const body = new FormData()
      if (role === 'vocal' || role === 'instrumental' || role === 'logo') body.append('role', role)
      if (version) body.append('version', version)
      body.append('file', file)
      try {
        const { id: assetId } = await upload<{ id: string }>(`/api/projects/${id}/assets`, body, (ratio) => setUploads((list) => list.map((item) => (item.key === key ? { ...item, ratio } : item))))
        added.push(assetId)
        await reload()
      } catch (error) {
        say(`${file.name}: ${(error as Error).message}`, true)
      }
      setUploads((list) => list.filter((item) => item.key !== key))
    }
    // Nothing arranged yet, so put the whole set to work instead of only the first picture. Empty space next to a picture means the user placed it.
    const now = docRef.current
    const placed = now?.shots.some((shot) => shot.plate) && now.shots.some((shot) => !shot.plate)
    if (role === 'media' && now && !placed && new Set(now.shots.map((shot) => shot.plate).filter(Boolean)).size < 2 && assetsRef.current.length > 1) {
      const shots = autoScenes(assetsRef.current.map((asset) => asset.id), now.lyrics, now.duration)
      if (shots.length) change({ shots })
    }
    return added
  }, [change, flush, id, reload, say])

  const removeAsset = useCallback(async (assetId: string) => {
    try {
      await flush()
      await api(`/api/projects/${id}/assets/${assetId}`, { method: 'DELETE' })
      await reload()
    } catch (error) {
      say((error as Error).message, true)
    }
  }, [flush, id, reload, say])

  const openVersion = useCallback((next: string) => { flush().catch(() => undefined); setVersionId(next) }, [flush])

  const addVersion = useCallback(async (subtitle: string) => {
    await flush()
    const { id: version } = await api<{ id: string }>(`/api/projects/${id}/song-versions`, { method: 'POST', body: JSON.stringify({ subtitle }) })
    await reload()
    setVersionId(version)
  }, [flush, id, reload])

  const renameVersion = useCallback((version: string, subtitle: string) => {
    names.current.set(version, subtitle)
    setVersions((list) => list.map((item) => (item.id === version ? { ...item, subtitle } : item)))
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => { flush().catch(() => undefined) }, 800)
  }, [flush])

  const confirmVersion = useCallback(async (version: string) => {
    try {
      await api(`/api/projects/${id}/song-versions/${version}`, { method: 'PATCH', body: JSON.stringify({ stillFits: true }) })
      await reload()
    } catch (error) {
      say((error as Error).message, true)
    }
  }, [id, reload, say])

  const removeVersion = useCallback(async (version: string) => {
    try {
      names.current.delete(version)
      await api(`/api/projects/${id}/song-versions/${version}`, { method: 'DELETE' })
      setVersionId('')
      await reload()
    } catch (error) {
      say((error as Error).message, true)
    }
  }, [id, reload, say])

  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])

  useEffect(() => {
    if (!query.data || docRef.current) return
    adopt(query.data)
    query.data.jobs.filter(isLive).forEach((job) => watch(job.id))
  }, [adopt, query.data, watch])

  /* An agent can work on this song while it is open here. Unsaved edits stay and win when they save. */
  useEffect(() => {
    const look = async () => {
      if (document.hidden || !docRef.current || dirty.current.size || saving.current) return
      const pulse = await api<{ revision: number; jobs: string[] }>(`/api/projects/${id}/pulse`).catch(() => null)
      if (!pulse || !alive.current) return
      pulse.jobs.forEach(watch)
      if (pulse.revision > revision.current && !dirty.current.size && !saving.current) await reload().catch(() => undefined)
    }
    const beat = window.setInterval(look, 4000)
    return () => window.clearInterval(beat)
  }, [id, reload, watch])

  useEffect(() => {
    const leave = (event: BeforeUnloadEvent) => { if (dirty.current.size || saving.current || names.current.size) event.preventDefault() }
    window.addEventListener('beforeunload', leave)
    return () => {
      window.removeEventListener('beforeunload', leave)
      flush().catch(() => undefined)
      queryClient.removeQueries({ queryKey: ['project', id] })
      queryClient.invalidateQueries({ queryKey: ['projects'] })
    }
  }, [flush, id, queryClient])

  useEffect(() => {
    if (!notice) return
    const hide = window.setTimeout(() => setNotice(null), notice.bad ? 9000 : 3500)
    return () => window.clearTimeout(hide)
  }, [notice])

  const active = jobs.filter(isLive)
  const version = versions.find((item) => item.id === versionId) || null
  const shown = useMemo(() => (doc && version ? withVersion(doc, version) : doc), [doc, version])
  return {
    id, master: doc, doc: shown, versions, version, assets, jobs, uploads, saveState, notice, active,
    error: query.error as Error | null,
    canUndo: stamps.undo > 0,
    canRedo: stamps.redo > 0,
    lyricsLocked: Boolean(version) || active.some((job) => lyricJobs.includes(job.type)),
    media: assets.filter((asset) => asset.kind === 'still' || asset.kind === 'clip'),
    logos: assets.filter((asset) => asset.kind === 'logo'),
    url: (relPath: string) => `/media/${id}/${relPath}`,
    dismiss: () => setNotice(null),
    say, change, flush, undo, redo, reload, applyTemplate, startJob, cancelJob, parseLyrics, addFiles, removeAsset,
    openVersion, addVersion, renameVersion, confirmVersion, removeVersion,
  }
}

export type Studio = ReturnType<typeof useStudio>
