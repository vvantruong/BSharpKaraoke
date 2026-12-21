import { CheckIcon, ChevronLeftIcon, LockClosedIcon, MusicalNoteIcon } from '@heroicons/react/24/outline'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useState, type ChangeEvent, type DragEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import type { LyricLine, LyricStyleId, ProjectDoc, TemplateId } from '@bsharp/shared'
import { ImageEditor } from '@/components/editor/ImageEditor'
import { LyricEditor } from '@/components/editor/LyricEditor'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'

type Asset = { id: string; kind: string; relPath: string; originalName: string }
type Job = { id: string; type: string; status: string; progress: number; error?: string; resultPath?: string; creditsUsed?: number }
type ProjectResponse = {
  project: { id: string; title: string; artist: string; language?: string; templateId?: string; lyricStyle?: string; instructions?: string; produced?: boolean }
  doc: ProjectDoc
  assets: Asset[]
  jobs: Job[]
}
type Catalog = {
  templates: { id: TemplateId; name: string; description: string }[]
  lyricStyles: { id: LyricStyleId; name: string; description: string }[]
}
type Credits = { monthlyCredits: number; usedCredits: number; remainingCredits: number }
type FilmVersion = { version: number; createdAt: string; templateId?: string; lyricStyle?: string }

const steps = [
  { id: 'song', name: 'Stems', hint: 'Upload the vocal and instrumental' },
  { id: 'media', name: 'Media', hint: 'Add pictures and clips' },
  { id: 'lyrics', name: 'Lyrics', hint: 'Paste words, or let Grok write them' },
  { id: 'produce', name: 'Produce', hint: 'Grok codes the karaoke film' },
  { id: 'preview', name: 'Preview', hint: 'Watch, correct, then export' },
] as const

type StepId = typeof steps[number]['id']

export const EditorPage = () => {
  const { id = '' } = useParams()
  const queryClient = useQueryClient()
  const project = useQuery({ queryKey: ['project', id], queryFn: () => api<ProjectResponse>(`/api/projects/${id}`) })
  const catalog = useQuery({ queryKey: ['templates'], queryFn: () => api<Catalog>('/api/templates') })
  const credits = useQuery({ queryKey: ['credits'], queryFn: () => api<Credits>('/api/credits') })
  const versions = useQuery({ queryKey: ['versions', id], queryFn: () => api<{ versions: FilmVersion[] }>(`/api/projects/${id}/versions`) })
  const [lyricsText, setLyricsText] = useState('')
  const [instructions, setInstructions] = useState('')
  const [status, setStatus] = useState('')
  const [uploading, setUploading] = useState('')
  const [step, setStep] = useState<StepId>('song')
  const [busyJob, setBusyJob] = useState('')
  const doc = project.data?.doc

  useEffect(() => {
    if (doc?.lyrics?.length) setLyricsText(doc.lyrics.map((line) => line.text).join('\n'))
  }, [doc?.lyrics])

  useEffect(() => {
    if (doc?.instructions) setInstructions(doc.instructions)
  }, [doc?.instructions])

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['project', id] })
    queryClient.invalidateQueries({ queryKey: ['credits'] })
    queryClient.invalidateQueries({ queryKey: ['me'] })
    queryClient.invalidateQueries({ queryKey: ['versions', id] })
  }

  const uploadFiles = async (files: FileList | File[], role?: 'vocal' | 'instrumental') => {
    const list = Array.from(files)
    if (!list.length) return
    setUploading(`Uploading ${list.length} file${list.length === 1 ? '' : 's'}…`)
    for (const file of list) {
      const body = new FormData()
      if (role) body.append('role', role)
      body.append('file', file)
      await api(`/api/projects/${id}/assets`, { method: 'POST', body })
    }
    setUploading('')
    refresh()
  }

  const saveLyricsText = useMutation({
    mutationFn: () => api(`/api/projects/${id}/lyrics`, { method: 'PUT', body: JSON.stringify({ text: lyricsText }) }),
    onSuccess: refresh,
  })

  const saveLyricsLines = useMutation({
    mutationFn: (lines: LyricLine[]) => api(`/api/projects/${id}/lyrics`, { method: 'PUT', body: JSON.stringify({ lines }) }),
    onSuccess: refresh,
  })

  const saveDoc = useMutation({
    mutationFn: (next: ProjectDoc) => api(`/api/projects/${id}`, { method: 'PATCH', body: JSON.stringify({ doc: next }) }),
    onSuccess: refresh,
  })

  const saveSetup = useMutation({
    mutationFn: (body: { language?: string; templateId?: string; lyricStyle?: string; instructions?: string }) =>
      api(`/api/projects/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
    onSuccess: refresh,
  })

  const restoreVersion = useMutation({
    mutationFn: (version: number) => api(`/api/projects/${id}/versions/${version}/restore`, { method: 'POST' }),
    onSuccess: refresh,
  })

  const runJob = async (type: string) => {
    setBusyJob(type)
    setStatus(`Starting ${type}…`)
    try {
      const { jobId } = await api<{ jobId: string }>(`/api/projects/${id}/jobs/${type}`, { method: 'POST' })
      const poll = async () => {
        const { job } = await api<{ job: Job }>(`/api/jobs/${jobId}`)
        const creditNote = job.creditsUsed ? ` · ${job.creditsUsed} credits` : ''
        setStatus(`${job.type}: ${job.status} ${Math.round((job.progress || 0) * 100)}%${creditNote}`)
        if (job.status === 'queued' || job.status === 'running') {
          window.setTimeout(poll, 1000)
          return
        }
        setBusyJob('')
        if (job.status === 'error') setStatus(job.error || 'Job failed')
        else setStatus(`${job.type} finished${job.creditsUsed ? ` · ${job.creditsUsed} credits used` : ''}`)
        refresh()
      }
      poll()
    } catch (error) {
      setBusyJob('')
      setStatus(error instanceof Error ? error.message : 'Job failed')
    }
  }

  const previewUrl = useMemo(() => `/media/${id}/karaoke.html?preview=1&t=${project.dataUpdatedAt}`, [id, project.dataUpdatedAt])
  const exportJob = project.data?.jobs.find((job) => job.type === 'export' && job.status === 'done' && job.resultPath)
  const produceJob = project.data?.jobs.find((job) => job.type === 'produce' && job.status === 'done')
  const visuals = project.data?.assets.filter((asset) => asset.kind === 'still' || asset.kind === 'clip') || []
  const vocalAsset = project.data?.assets.find((asset) => asset.relPath === doc?.vocalStem)
  const instrumentalAsset = project.data?.assets.find((asset) => asset.relPath === doc?.instrumentalStem)
  const songReady = Boolean(doc?.vocalStem && doc?.instrumentalStem)
  const lyricsReady = Boolean(doc?.lyrics.length)
  const produced = Boolean(doc?.produced || project.data?.project.produced)
  const vocalUrl = doc?.vocalStem ? `/media/${id}/${doc.vocalStem}` : ''
  const mediaReady = visuals.length > 0
  const stepBusy = Boolean(uploading) || Boolean(busyJob) || saveLyricsText.isPending || saveLyricsLines.isPending || saveDoc.isPending || saveSetup.isPending || restoreVersion.isPending

  const stepDone: Record<StepId, boolean> = {
    song: songReady,
    media: mediaReady,
    lyrics: lyricsReady,
    produce: produced,
    preview: Boolean(exportJob),
  }

  const stepIndex = steps.findIndex((item) => item.id === step)

  const canOpenStep = (id: StepId) => {
    const target = steps.findIndex((item) => item.id === id)
    if (target <= 0) return true
    if (!songReady) return false
    if (target > 1 && !mediaReady) return false
    if (target > 3 && !produced) return false
    if (stepBusy && target > stepIndex) return false
    return true
  }

  const handleStepSelect = (id: StepId) => {
    if (!canOpenStep(id)) return
    setStep(id)
  }

  const handleStemChange = (role: 'vocal' | 'instrumental') => (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files) uploadFiles(event.target.files, role)
  }

  const handleDropStem = (role: 'vocal' | 'instrumental') => (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault()
    if (event.dataTransfer.files.length) uploadFiles(event.dataTransfer.files, role)
  }

  const handleSaveInstructions = () => {
    saveSetup.mutate({ instructions })
  }

  if (!project.data || !doc) {
    return <p className="text-sm text-gray-400">Loading project…</p>
  }

  return (
    <div>
      <nav aria-label="Back" className="sm:hidden">
        <Link to="/" className="flex items-center text-sm font-medium text-gray-400 hover:text-gray-300">
          <ChevronLeftIcon aria-hidden="true" className="mr-1 -ml-1 size-5 shrink-0 text-gray-500" />
          Back
        </Link>
      </nav>
      <nav aria-label="Breadcrumb" className="hidden sm:flex">
        <ol role="list" className="flex items-center space-x-4">
          <li>
            <Link to="/" className="text-sm font-medium text-gray-400 hover:text-gray-300">Projects</Link>
          </li>
          <li className="text-sm font-medium text-gray-500">/</li>
          <li>
            <span className="text-sm font-medium text-gray-300">{project.data.project.title}</span>
          </li>
        </ol>
      </nav>

      <div className="mt-4">
        <h1 className="text-2xl/7 font-bold text-white sm:text-3xl sm:tracking-tight">{project.data.project.title}</h1>
        <p className="mt-2 text-sm text-gray-400">Grok codes a karaoke music video from your song, pictures, lyrics, template, and instructions.</p>
        {credits.data ? <p className="mt-2 text-sm text-gray-300">{credits.data.remainingCredits} of {credits.data.monthlyCredits} AI credits left this month</p> : null}
      </div>

      <nav aria-label="Progress" className="mt-8">
        <ol role="list" className="grid gap-3 md:grid-cols-3 xl:grid-cols-5">
          {steps.map((item, index) => {
            const locked = !canOpenStep(item.id)
            return (
              <li key={item.id}>
                <button
                  type="button"
                  disabled={locked}
                  aria-disabled={locked}
                  aria-current={step === item.id ? 'step' : undefined}
                  onClick={() => handleStepSelect(item.id)}
                  className={cn(
                    'flex w-full flex-col rounded-lg px-3 py-3 text-left outline -outline-offset-1',
                    step === item.id ? 'bg-indigo-500/15 outline-indigo-400' : 'bg-gray-800/50 outline-white/10 hover:bg-white/5',
                    locked ? 'cursor-not-allowed opacity-50 hover:bg-gray-800/50' : '',
                  )}
                >
                  <span className="flex items-center gap-2 text-sm font-semibold text-white">
                    {stepDone[item.id] ? <CheckIcon aria-hidden="true" className="size-4 text-indigo-400" /> : locked ? <LockClosedIcon aria-hidden="true" className="size-4 text-gray-500" /> : <span className="text-gray-500">{index + 1}</span>}
                    {item.name}
                  </span>
                  <span className="mt-1 text-xs text-gray-400">{locked ? 'Finish the current step first' : item.hint}</span>
                </button>
              </li>
            )
          })}
        </ol>
      </nav>

      {status || uploading ? <p className="mt-4 text-sm text-gray-400">{uploading || status}</p> : null}

      <Card className="mt-6 p-4 sm:p-6">
        {step === 'song' ? (
          <div className="space-y-4">
            <h2 className="text-base font-semibold text-white">1. Vocal and instrumental stems</h2>
            <p className="text-sm text-gray-400">Upload both stems before continuing. The vocal is used for lyric timing. The instrumental plays in preview and export.</p>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-3">
                <label
                  className="flex cursor-pointer justify-center rounded-lg border border-dashed border-white/25 px-6 py-8"
                  onDrop={handleDropStem('vocal')}
                  onDragOver={(event) => event.preventDefault()}
                >
                  <div className="text-center">
                    <MusicalNoteIcon aria-hidden="true" className="mx-auto size-10 text-gray-600" />
                    <p className="mt-3 text-sm font-semibold text-indigo-400">Upload vocal stem</p>
                    <p className="text-xs text-gray-400">{vocalAsset?.originalName || 'MP3, WAV, or M4A'}</p>
                    <input className="sr-only" type="file" accept="audio/*" aria-label="Upload vocal stem" onChange={handleStemChange('vocal')} />
                  </div>
                </label>
                {doc.vocalStem ? <audio className="w-full" controls aria-label="Vocal stem" src={`/media/${id}/${doc.vocalStem}`} /> : null}
              </div>
              <div className="space-y-3">
                <label
                  className="flex cursor-pointer justify-center rounded-lg border border-dashed border-white/25 px-6 py-8"
                  onDrop={handleDropStem('instrumental')}
                  onDragOver={(event) => event.preventDefault()}
                >
                  <div className="text-center">
                    <MusicalNoteIcon aria-hidden="true" className="mx-auto size-10 text-gray-600" />
                    <p className="mt-3 text-sm font-semibold text-indigo-400">Upload instrumental stem</p>
                    <p className="text-xs text-gray-400">{instrumentalAsset?.originalName || 'MP3, WAV, or M4A'}</p>
                    <input className="sr-only" type="file" accept="audio/*" aria-label="Upload instrumental stem" onChange={handleStemChange('instrumental')} />
                  </div>
                </label>
                {doc.instrumentalStem ? <audio className="w-full" controls aria-label="Instrumental stem" src={`/media/${id}/${doc.instrumentalStem}`} /> : null}
              </div>
            </div>
            <label className="block text-sm text-gray-300">
              Lyric language
              <select
                className="mt-2 block w-full rounded-md bg-white/5 px-3 py-2 text-white outline-1 -outline-offset-1 outline-white/10"
                value={doc.language || 'auto'}
                onChange={(event) => saveSetup.mutate({ language: event.target.value })}
              >
                <option value="auto">Auto detect</option>
                <option value="vi">Vietnamese</option>
                <option value="en">English</option>
              </select>
            </label>
            <label className="block text-sm text-gray-300">
              Film template
              <select
                className="mt-2 block w-full rounded-md bg-white/5 px-3 py-2 text-white outline-1 -outline-offset-1 outline-white/10"
                value={doc.templateId || 'cinematic'}
                onChange={(event) => saveSetup.mutate({ templateId: event.target.value })}
              >
                {(catalog.data?.templates || []).map((template) => (
                  <option key={template.id} value={template.id}>{template.name}</option>
                ))}
              </select>
            </label>
            <label className="block text-sm text-gray-300">
              Lyric animation
              <select
                className="mt-2 block w-full rounded-md bg-white/5 px-3 py-2 text-white outline-1 -outline-offset-1 outline-white/10"
                value={doc.lyricStyle || 'bounce-ball'}
                onChange={(event) => saveSetup.mutate({ lyricStyle: event.target.value })}
              >
                {(catalog.data?.lyricStyles || []).map((style) => (
                  <option key={style.id} value={style.id}>{style.name}</option>
                ))}
              </select>
            </label>
            <label htmlFor="instructions" className="block text-sm/6 font-medium text-white">Production instructions</label>
            <textarea
              id="instructions"
              rows={5}
              className="block w-full rounded-md bg-white/5 px-3 py-1.5 text-base text-white outline-1 -outline-offset-1 outline-white/10 placeholder:text-gray-500 focus:outline-2 focus:-outline-offset-2 focus:outline-indigo-500 sm:text-sm/6"
              value={instructions}
              onChange={(event) => setInstructions(event.target.value)}
              placeholder="Dark romantic Vietnamese ballad. Slow photo-album pacing. Keep the chorus warm and close."
            />
            <Button type="button" onClick={handleSaveInstructions} disabled={saveSetup.isPending}>Save instructions</Button>
            <div className="flex justify-end">
              <Button type="button" disabled={!canOpenStep('media')} onClick={() => handleStepSelect('media')}>Continue to media</Button>
            </div>
          </div>
        ) : null}

        {step === 'media' ? (
          <div className="space-y-4">
            <h2 className="text-base font-semibold text-white">2. Pictures and clips</h2>
            <p className="text-sm text-gray-400">Upload the images and videos Grok should use in the film. You can still drag them onto shots.</p>
            <ImageEditor
              projectId={id}
              duration={doc.duration}
              shots={doc.shots}
              visuals={visuals}
              onUpload={uploadFiles}
              onChange={(shots) => saveDoc.mutate({ ...doc, shots })}
            />
            <div className="flex justify-end">
              <Button type="button" disabled={!canOpenStep('lyrics')} onClick={() => handleStepSelect('lyrics')}>Continue to lyrics</Button>
            </div>
          </div>
        ) : null}

        {step === 'lyrics' ? (
          <div className="space-y-4">
            <h2 className="text-base font-semibold text-white">3. Lyrics</h2>
            <p className="text-sm text-gray-400">Paste the sung words if you have them. If this stays empty, Grok and the vocal timing tools will write the lyrics during production.</p>
            <label htmlFor="lyrics" className="block text-sm/6 font-medium text-white">Paste lyrics</label>
            <textarea
              id="lyrics"
              rows={6}
              className="block w-full rounded-md bg-white/5 px-3 py-1.5 text-base text-white outline-1 -outline-offset-1 outline-white/10 placeholder:text-gray-500 focus:outline-2 focus:-outline-offset-2 focus:outline-indigo-500 sm:text-sm/6"
              value={lyricsText}
              onChange={(event) => setLyricsText(event.target.value)}
              placeholder="One sung line per row."
            />
            <Button type="button" onClick={() => saveLyricsText.mutate()} disabled={saveLyricsText.isPending}>Save lyrics</Button>
            <div className="flex justify-end">
              <Button type="button" disabled={!canOpenStep('produce')} onClick={() => handleStepSelect('produce')}>Continue to produce</Button>
            </div>
          </div>
        ) : null}

        {step === 'produce' ? (
          <div className="space-y-4">
            <h2 className="text-base font-semibold text-white">4. Produce with Grok</h2>
            <p className="text-sm text-gray-400">Grok cleans the lyrics, codes the complete karaoke film from the chosen template, and returns a previewable motion graphic. Each Grok call is charged to this month’s credits.</p>
            {credits.data ? <p className="text-sm text-gray-300">{credits.data.remainingCredits} credits remaining</p> : null}
            {produceJob?.creditsUsed ? <p className="text-sm text-gray-300">Last production used {produceJob.creditsUsed} credits</p> : null}
            <Button type="button" disabled={!songReady || Boolean(busyJob)} onClick={() => runJob('produce')}>
              {produced ? 'Produce again with Grok' : 'Produce karaoke film'}
            </Button>
            <div className="flex justify-end">
              <Button type="button" disabled={!canOpenStep('preview')} onClick={() => handleStepSelect('preview')}>Continue to preview</Button>
            </div>
          </div>
        ) : null}

        {step === 'preview' ? (
          <div className="space-y-4">
            <h2 className="text-base font-semibold text-white">5. Preview and export</h2>
            <p className="text-sm text-gray-400">Watch the coded film, drag any lyric that is still off, then export the MP4.</p>
            <iframe title="Karaoke preview" src={previewUrl} className="aspect-video w-full rounded-lg bg-black" allow="autoplay" />
            {lyricsReady && vocalUrl ? (
              <LyricEditor
                audioUrl={vocalUrl}
                duration={doc.duration || 1}
                lyrics={doc.lyrics}
                onSave={(lines) => saveLyricsLines.mutate(lines)}
              />
            ) : null}
            <ImageEditor
              projectId={id}
              duration={doc.duration}
              shots={doc.shots}
              visuals={visuals}
              onUpload={uploadFiles}
              onChange={(shots) => saveDoc.mutate({ ...doc, shots })}
            />
            {versions.data?.versions.length ? (
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-white">Saved versions</h3>
                <ul className="space-y-2">
                  {versions.data.versions.map((item) => (
                    <li key={item.version} className="flex items-center justify-between rounded-md bg-white/5 px-3 py-2">
                      <span className="text-sm text-gray-300">Version {item.version}{item.createdAt ? ` · ${new Date(item.createdAt).toLocaleString()}` : ''}</span>
                      <Button type="button" variant="outline" disabled={restoreVersion.isPending || item.version === doc.version} onClick={() => restoreVersion.mutate(item.version)}>
                        Restore
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <div className="flex flex-wrap gap-3">
              <Button type="button" disabled={!songReady || Boolean(busyJob)} onClick={() => runJob('produce')}>Rebuild with Grok</Button>
              <Button type="button" disabled={Boolean(busyJob) || !produced} onClick={() => runJob('export')}>Export MP4</Button>
              {exportJob ? (
                <a className="inline-flex items-center rounded-md bg-white/10 px-3 py-2 text-sm font-semibold text-white inset-ring inset-ring-white/5 hover:bg-white/20" href={`/media/${id}/${exportJob.resultPath}`}>
                  Download
                </a>
              ) : null}
            </div>
          </div>
        ) : null}
      </Card>
    </div>
  )
}
