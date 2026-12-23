import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import { defaultEqualizer, defaultPalette, type DocPatch, type EditableKey, type JobType, type ProjectDoc } from '@bsharp/shared'
import { api, upload } from '@/lib/api'
import { autoScenes } from './scenes'

export type Asset = { id: string; kind: string; relPath: string; originalName: string; durationMs: number | null }
export type Job = { id: string; type: JobType; status: string; progress: number; error?: string | null; resultPath?: string | null; creditsUsed?: number; createdAt: string; updatedAt: string }
type ProjectResponse = { project: { id: string }; doc: ProjectDoc; assets: Asset[]; jobs: Job[] }
export type Role = 'vocal' | 'instrumental' | 'song' | 'media'
export type Upload = { key: string; name: string; role: Role; ratio: number }
export type SaveState = 'saved' | 'saving' | 'failed'

const lyricJobs: JobType[] = ['parse', 'align', 'transcribe', 'produce', 'separate', 'build']

const withDefaults = (doc: ProjectDoc): ProjectDoc => ({
  ...doc,
  templateId: doc.templateId || 'cinematic',
  lyricStyle: doc.lyricStyle || 'bounce-ball',
  lyricFont: doc.lyricFont || 'sans',
  lyricScale: doc.lyricScale || 1,
  equalizer: { ...defaultEqualizer, ...doc.equalizer },
  palette: { ...defaultPalette, ...doc.palette },
  filmSource: doc.filmSource || (doc.produced ? 'ai' : 'studio'),
})

const isLive = (job: Job) => (job.status === 'queued' || job.status === 'running') && Date.now() - Date.parse(job.updatedAt) < 10 * 60 * 1000

export const useStudio = (id: string) => {
  const queryClient = useQueryClient()
  const query = useQuery({ queryKey: ['project', id], queryFn: () => api<ProjectResponse>(`/api/projects/${id}`), staleTime: Infinity, refetchOnWindowFocus: false })
  const [doc, setDocState] = useState<ProjectDoc | null>(null)
  const [assets, setAssets] = useState<Asset[]>([])
  const [jobs, setJobs] = useState<Job[]>([])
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

  const say = useCallback((text: string, bad = false) => setNotice({ text, bad }), [])

  const setDoc = useCallback((next: ProjectDoc) => {
    docRef.current = next
    setDocState(next)
  }, [])
  const countHistory = () => setStamps({ undo: past.current.length, redo: future.current.length })

  const flush = useCallback(async (): Promise<void> => {
    window.clearTimeout(timer.current)
    if (saving.current) await saving.current.catch(() => undefined)
    if (!dirty.current.size || !docRef.current) return
    const keys = [...dirty.current]
    dirty.current.clear()
    const patch: DocPatch = {}
    keys.forEach((key) => Object.assign(patch, { [key]: docRef.current?.[key] }))
    if (patch.title !== undefined && !patch.title.trim()) patch.title = 'Untitled karaoke'
    setSaveState('saving')
    const run = api(`/api/projects/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }).then(() => {
      if (!dirty.current.size) setSaveState('saved')
    }, (error: Error) => {
      keys.forEach((key) => dirty.current.add(key))
      setSaveState('failed')
      say(`Your last change is not saved. ${error.message}`, true)
      throw error
    }).finally(() => { saving.current = null })
    saving.current = run
    return run
  }, [id, say])

  const queueSave = useCallback(() => {
    setSaveState('saving')
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => { flush().catch(() => undefined) }, 600)
  }, [flush])

  /* merge: edits with the same key within a second count as one undo step. */
  const change = useCallback((patch: DocPatch, merge = '') => {
    const current = docRef.current
    if (!current) return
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
    const target = from.current.pop()
    const current = docRef.current
    if (!target || !current) return
    to.current.push(current)
    lastMerge.current = { key: '', at: 0 }
    const editable = ['title', 'artist', 'language', 'templateId', 'lyricStyle', 'lyricFont', 'lyricScale', 'equalizer', 'instructions', 'brand', 'palette', 'shots', 'lyrics'] as const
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
  }, [setDoc])

  const reload = useCallback(async () => {
    const data = await api<ProjectResponse>(`/api/projects/${id}`)
    if (alive.current) adopt(data)
  }, [adopt, id])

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
      if (job.status === 'done' && job.type !== 'export') say({
        parse: 'Lyrics are ready', align: 'Every word is matched to the vocal', transcribe: 'Lyrics written down and synced', separate: 'Your song is split into stems', produce: 'The AI film is ready',
      }[job.type as string] || 'Done')
      await reload().catch(() => undefined)
      queryClient.invalidateQueries({ queryKey: ['credits'] })
      queryClient.invalidateQueries({ queryKey: ['versions', id] })
    }
    poll()
  }, [id, queryClient, reload, say])

  const startJob = useCallback(async (type: JobType) => {
    try {
      await flush()
      const { jobId } = await api<{ jobId: string }>(`/api/projects/${id}/jobs/${type}`, { method: 'POST' })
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
    if (!files.length) return
    await flush().catch(() => undefined)
    const added: string[] = []
    for (const file of files) {
      const key = `${file.name}-${Math.random()}`
      setUploads((list) => [...list, { key, name: file.name, role, ratio: 0 }])
      const body = new FormData()
      if (role === 'vocal' || role === 'instrumental') body.append('role', role)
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
    // Nothing arranged yet, so put the whole set to work instead of only the first picture.
    const now = docRef.current
    if (role === 'media' && now && new Set(now.shots.map((shot) => shot.plate).filter(Boolean)).size < 2 && assetsRef.current.length > 1) {
      const shots = autoScenes(assetsRef.current.map((asset) => asset.id), now.lyrics, now.duration, now.shots.find((shot) => shot.kind === 'title'))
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

  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])

  useEffect(() => {
    if (!query.data || docRef.current) return
    adopt(query.data)
    query.data.jobs.filter(isLive).forEach((job) => watch(job.id))
  }, [adopt, query.data, watch])

  useEffect(() => {
    const leave = (event: BeforeUnloadEvent) => { if (dirty.current.size || saving.current) event.preventDefault() }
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
  return {
    id, doc, assets, jobs, uploads, saveState, notice, active,
    error: query.error as Error | null,
    canUndo: stamps.undo > 0,
    canRedo: stamps.redo > 0,
    lyricsLocked: active.some((job) => lyricJobs.includes(job.type)),
    media: assets.filter((asset) => asset.kind === 'still' || asset.kind === 'clip'),
    url: (relPath: string) => `/media/${id}/${relPath}`,
    dismiss: () => setNotice(null),
    say, change, flush, undo, redo, reload, startJob, cancelJob, parseLyrics, addFiles, removeAsset,
  }
}

export type Studio = ReturnType<typeof useStudio>
