import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import type { LyricLine, ProjectDoc, Shot } from '@bsharp/shared'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/api'

type Asset = { id: string; kind: string; relPath: string; originalName: string }
type Job = { id: string; type: string; status: string; progress: number; error?: string; resultPath?: string }
type ProjectResponse = {
  project: { id: string; title: string; artist: string }
  doc: ProjectDoc
  assets: Asset[]
  jobs: Job[]
}

export const EditorPage = () => {
  const { id = '' } = useParams()
  const queryClient = useQueryClient()
  const project = useQuery({ queryKey: ['project', id], queryFn: () => api<ProjectResponse>(`/api/projects/${id}`) })
  const [lyricsText, setLyricsText] = useState('')
  const [status, setStatus] = useState('')
  const doc = project.data?.doc

  useEffect(() => {
    if (doc?.lyrics?.length) setLyricsText(doc.lyrics.map((line) => line.text).join('\n'))
  }, [doc?.lyrics])

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['project', id] })

  const upload = async (file: File) => {
    const body = new FormData()
    body.append('file', file)
    await api(`/api/projects/${id}/assets`, { method: 'POST', body })
    refresh()
  }

  const saveLyrics = useMutation({
    mutationFn: () => api(`/api/projects/${id}/lyrics`, { method: 'PUT', body: JSON.stringify({ text: lyricsText }) }),
    onSuccess: refresh,
  })

  const saveDoc = useMutation({
    mutationFn: (next: ProjectDoc) => api(`/api/projects/${id}`, { method: 'PATCH', body: JSON.stringify({ doc: next }) }),
    onSuccess: refresh,
  })

  const runJob = async (type: string) => {
    setStatus(`Starting ${type}…`)
    const { jobId } = await api<{ jobId: string }>(`/api/projects/${id}/jobs/${type}`, { method: 'POST' })
    const poll = async () => {
      const { job } = await api<{ job: Job }>(`/api/jobs/${jobId}`)
      setStatus(`${job.type}: ${job.status} ${Math.round((job.progress || 0) * 100)}%`)
      if (job.status === 'queued' || job.status === 'running') {
        window.setTimeout(poll, 1000)
        return
      }
      if (job.status === 'error') setStatus(job.error || 'Job failed')
      refresh()
    }
    poll()
  }

  const previewUrl = useMemo(() => `/media/${id}/karaoke.html?t=${Date.now()}`, [id, project.dataUpdatedAt])
  const exportJob = project.data?.jobs.find((job) => job.type === 'export' && job.status === 'done' && job.resultPath)

  const handleWordTime = (lineIndex: number, wordIndex: number, fs: number) => {
    if (!doc) return
    const lyrics: LyricLine[] = doc.lyrics.map((line, li) => ({
      ...line,
      w: line.w.map((word, wi) => (li === lineIndex && wi === wordIndex ? { ...word, fs, fe: Math.max(word.fe, fs + 0.12) } : word)),
    }))
    saveDoc.mutate({ ...doc, lyrics })
  }

  const handleShotPlate = (shotId: string, plate: string) => {
    if (!doc) return
    const shots: Shot[] = doc.shots.map((shot) => (shot.id === shotId ? { ...shot, plate } : shot))
    saveDoc.mutate({ ...doc, shots })
  }

  if (!project.data || !doc) return <p>Loading project…</p>

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl text-[#e8c484]">{project.data.project.title}</h1>
          <p className="text-sm text-[#cbb892]">{project.data.project.artist || 'Karaoke film'}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => runJob('analyze')}>Analyze + compile</Button>
          <Button onClick={() => runJob('export')}>Export MP4</Button>
          {exportJob ? <a className="self-center text-[#e8c484]" href={`/media/${id}/${exportJob.resultPath}`}>Download MP4</a> : null}
        </div>
      </div>
      {status ? <p className="text-sm text-[#cbb892]">{status}</p> : null}

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card className="overflow-hidden p-0">
          <iframe title="Karaoke preview" src={previewUrl} className="aspect-video w-full bg-black" />
        </Card>
        <Card className="space-y-3">
          <h2 className="text-lg text-[#e8c484]">Assets</h2>
          <label className="block text-sm">Audio
            <Input type="file" accept="audio/*" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
          </label>
          <label className="block text-sm">Images or videos
            <Input type="file" accept="image/*,video/*" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
          </label>
          <ul className="max-h-48 space-y-1 overflow-auto text-sm text-[#cbb892]">
            {project.data.assets.map((asset) => <li key={asset.id}>{asset.kind}: {asset.originalName}</li>)}
          </ul>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-3">
          <h2 className="text-lg text-[#e8c484]">Lyrics</h2>
          <textarea
            className="min-h-40 w-full rounded-md border border-[#3a2e22] bg-[#16120d] p-3 text-sm"
            value={lyricsText}
            onChange={(e) => setLyricsText(e.target.value)}
            placeholder="Paste lyrics, one line per row. Leave blank to draft placeholder lines after analyze."
          />
          <Button onClick={() => saveLyrics.mutate()}>Save lyrics + draft timing</Button>
          <div className="max-h-72 space-y-3 overflow-auto text-sm">
            {doc.lyrics.map((line, lineIndex) => (
              <div key={`${line.text}-${lineIndex}`}>
                <p className="mb-1 text-[#cbb892]">{line.text}</p>
                <div className="flex flex-wrap gap-2">
                  {line.w.map((word, wordIndex) => (
                    <label key={`${word.w}-${wordIndex}`} className="flex items-center gap-1 rounded border border-[#3a2e22] px-2 py-1">
                      <span>{word.w}</span>
                      <input
                        className="w-16 bg-transparent text-[#e8c484]"
                        type="number"
                        step="0.01"
                        value={word.fs}
                        onChange={(e) => handleWordTime(lineIndex, wordIndex, Number(e.target.value))}
                      />
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Card>
        <Card className="space-y-3">
          <h2 className="text-lg text-[#e8c484]">Shots</h2>
          {doc.shots.map((shot) => (
            <div key={shot.id} className="rounded border border-[#3a2e22] p-3 text-sm">
              <p>{shot.label} · {shot.from.toFixed(1)}s – {shot.to.toFixed(1)}s</p>
              {shot.kind === 'plate' ? (
                <select
                  className="mt-2 w-full rounded border border-[#3a2e22] bg-[#16120d] p-2"
                  value={shot.plate || ''}
                  onChange={(e) => handleShotPlate(shot.id, e.target.value)}
                >
                  <option value="">No media</option>
                  {project.data.assets.filter((asset) => asset.kind === 'still' || asset.kind === 'clip').map((asset) => (
                    <option key={asset.id} value={asset.id}>{asset.originalName}</option>
                  ))}
                </select>
              ) : null}
            </div>
          ))}
        </Card>
      </div>
    </div>
  )
}
