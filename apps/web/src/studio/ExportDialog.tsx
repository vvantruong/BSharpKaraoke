import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from '@headlessui/react'
import { ArrowDownTrayIcon, XMarkIcon } from '@heroicons/react/24/outline'
import { exportFormat, exportFormatIds, exportFormats, isLosslessAudio, type ExportFormatId, type ProjectDoc } from '@bsharp/shared'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { clock } from '@/lib/api'
import { Progress } from './parts'
import type { Job, Studio } from './useStudio'
import { versionTrouble } from './VersionPanel'

const versionOf = (job: Job) => job.params?.versionId || ''
const formatOf = (job: Job) => exportFormat(job.params?.format)
const sizeText = (bytes: number) => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1e6))} MB`)
const soundOf = (job: Job) => (formatOf(job).id !== 'master' ? '' : job.params?.lossless ? 'Lossless sound' : 'Sound from a compressed track')

/* The browser remembers the last choice. */
const CHOICE = 'studio-export-format'
const readChoice = (): ExportFormatId => {
  try {
    const saved = localStorage.getItem(CHOICE) as ExportFormatId
    return exportFormatIds.includes(saved) ? saved : 'master'
  } catch { return 'master' }
}

/* Off until the owner turns it on, because it takes over most of the computer. */
const FAST = 'studio-export-fast'
const readFast = () => {
  try { return localStorage.getItem(FAST) === 'on' } catch { return false }
}

export const ExportDialog = ({ studio, open, onClose }: { studio: Studio; open: boolean; onClose: () => void }) => {
  const doc = studio.master as ProjectDoc
  const [format, setFormat] = useState(readChoice)
  const choose = (id: ExportFormatId) => {
    setFormat(id)
    try { localStorage.setItem(CHOICE, id) } catch { /* Private windows may refuse. It still works until the page closes. */ }
  }
  const rows = [
    { id: '', name: studio.versions.length ? doc.subtitle || 'Original' : doc.title, audio: doc.audio, ready: Boolean(doc.audio), note: doc.audio ? '' : 'Add a backing track first.' },
    ...studio.versions.map((version) => ({ id: version.id, name: version.subtitle, audio: version.audio?.path, ready: !['no-audio', 'length'].includes(version.problem || ''), note: versionTrouble(version) })),
  ]
  const exports = studio.jobs.filter((job) => job.type === 'export')
  const running = (id: string) => studio.active.filter((job) => job.type === 'export' && versionOf(job) === id)
  const making = (id: string) => running(id).some((job) => formatOf(job).id === format)
  const done = exports.filter((job) => job.status === 'done' && job.resultPath)
  const waiting = rows.filter((row) => row.ready && !making(row.id))
  const stuck = studio.active.every((job) => job.status === 'queued') && studio.active.some((job) => job.type === 'export' && Date.now() - Date.parse(job.createdAt) > 9000)
  const label = (id: string) => (id ? studio.versions.find((version) => version.id === id)?.subtitle || 'Deleted version' : doc.subtitle || '')
  const [fast, setFast] = useState(readFast)
  const chooseFast = (on: boolean) => {
    setFast(on)
    try { localStorage.setItem(FAST, on ? 'on' : 'off') } catch { /* The same as above. */ }
  }
  const compressed = rows.filter((row) => row.audio && !isLosslessAudio(row.audio))
  const fileName = (job: Job) => `${[doc.artist, doc.title, label(versionOf(job))].filter(Boolean).join(' - ')} (Karaoke${formatOf(job).width > 1920 ? ' 4K' : ''})${formatOf(job).ext}`.replace(/[/\\:]/g, '-')
  const exportAll = async () => { for (const row of waiting) await studio.startJob('export', row.id, format, fast) }
  const gaps = [
    !doc.lyrics.length && 'There are no lyrics yet.',
    !studio.media.length && 'There are no pictures, so the film uses moving colour.',
  ].filter(Boolean)
  return (
    <Dialog open={open} onClose={onClose} className="relative z-50">
      <DialogBackdrop className="fixed inset-0 bg-black/65" />
      <div className="fixed inset-0 grid place-items-center overflow-y-auto p-4">
        <DialogPanel className="w-full max-w-md rounded-2xl bg-panel p-6 shadow-2xl">
          <div className="flex items-start justify-between">
            <DialogTitle className="text-lg font-semibold">Export video</DialogTitle>
            <Button variant="ghost" size="icon" className="-mt-1.5 -mr-2" aria-label="Close" onClick={onClose}><XMarkIcon className="size-5" /></Button>
          </div>
          <p className="mt-1 text-sm text-mute">{clock(doc.duration)} long, with the backing track as sound.</p>
          <fieldset className="mt-4 grid gap-2">
            <legend className="sr-only">Quality</legend>
            {exportFormats.map((item) => (
              <label key={item.id} className="flex cursor-pointer items-start gap-3 rounded-xl border border-line px-4 py-2.5 text-sm hover:bg-raised has-checked:border-text">
                <input type="radio" name="export-format" className="mt-0.5" value={item.id} checked={format === item.id} onChange={() => choose(item.id)} />
                <span className="min-w-0 flex-1">
                  <span className="flex justify-between gap-3"><span className="font-medium">{item.name}</span><span className="text-[13px] text-mute">{item.width} × {item.height}, {item.ext.slice(1).toUpperCase()}</span></span>
                  <span className="block text-[13px] text-mute">{item.description}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <label className="mt-3 flex cursor-pointer items-start gap-3 px-1 text-sm">
            <input type="checkbox" className="mt-0.5" checked={fast} onChange={(event) => chooseFast(event.target.checked)} />
            <span>
              <span className="block font-medium">Faster export</span>
              <span className="block text-[13px] text-mute">Uses much more of your computer, so other apps may slow down. The quality is the same.</span>
            </span>
          </label>
          {format !== '1080p' ? <p className="mt-3 text-[13px] text-mute">4K takes longer to make. Lyrics and effects are drawn in full 4K. Pictures and videos stay as sharp as the files you added.</p> : null}
          {format === 'master' && compressed.length ? <p className="mt-2 text-[13px] text-lyric">{rows.length > 1 ? `Already compressed: ${compressed.map((row) => row.name).join(', ')}.` : 'Your backing track is already compressed.'} The sound will not lose more, but it cannot be lossless. Upload a WAV or FLAC for that.</p> : null}
          {gaps.map((gap) => <p key={String(gap)} className="mt-3 text-sm text-lyric">{gap}</p>)}
          <ul className="mt-5 divide-y divide-line/60 rounded-xl border border-line">
            {rows.map((row) => {
              const again = done.some((item) => versionOf(item) === row.id && formatOf(item).id === format)
              return (
                <li key={row.id} className="px-4 py-3 text-sm">
                  <div className="flex items-center gap-3">
                    <span className="min-w-0 flex-1 truncate font-medium">{row.name}</span>
                    {making(row.id) ? null : <Button size="sm" variant={rows.length > 1 ? 'outline' : 'default'} aria-label={`Export ${row.name}`} disabled={!row.ready} onClick={() => studio.startJob('export', row.id, format, fast)}>{again ? 'Export again' : 'Export'}</Button>}
                  </div>
                  {running(row.id).map((job) => (
                    <div key={job.id} className="mt-1">
                      <div className="flex items-center gap-3">
                        <span className="min-w-0 flex-1 text-[13px] text-mute">{formatOf(job).name}</span>
                        <span className="text-[13px] text-mute tabular-nums" role="status">{job.status === 'queued' ? 'Waiting' : `${Math.round(job.progress * 100)}%`}</span>
                        <Button variant="ghost" size="sm" aria-label={`Cancel ${row.name}, ${formatOf(job).name}`} onClick={() => studio.cancelJob(job.id)}>Cancel</Button>
                      </div>
                      {job.status === 'running' ? <Progress value={job.progress} /> : null}
                    </div>
                  ))}
                  {row.note ? <p className="mt-1 text-[13px] text-lyric">{row.note}</p> : null}
                </li>
              )
            })}
          </ul>
          {rows.length > 1 && waiting.length ? <Button className="mt-3 w-full" onClick={exportAll}>{waiting.length === rows.length ? `Export all ${rows.length}` : `Export the other ${waiting.length}`}</Button> : null}
          {rows.some((row) => running(row.id).length) ? <p className="mt-3 text-[13px] text-mute">Videos are made one at a time. You can keep working.</p> : null}
          {stuck ? <p className="mt-2 text-[13px] text-lyric">Still waiting for the background worker. Start it with <code>npm run dev:worker</code>.</p> : null}
          {done.length ? (
            <div className="mt-6">
              <h3 className="text-sm font-semibold">Finished videos</h3>
              <p className="mt-1 text-[13px] text-mute">Edits you make now are not in these. Export again to include them.</p>
              <ul className="mt-2 max-h-64 divide-y divide-line/60 overflow-y-auto">
                {done.map((job) => (
                  <li key={job.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <span className="min-w-0">
                      {rows.length > 1 || versionOf(job) ? <span className="block truncate">{label(versionOf(job)) || 'Original'}</span> : null}
                      <span className="block text-mute">{new Date(job.updatedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span>
                      <span className="block text-[13px] text-mute">{[formatOf(job).name, soundOf(job), job.params?.bytes && sizeText(job.params.bytes)].filter(Boolean).join(', ')}</span>
                    </span>
                    <Button asChild variant="outline" size="sm"><a href={studio.url(job.resultPath as string)} download={fileName(job)}><ArrowDownTrayIcon className="size-4" /> Download</a></Button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </DialogPanel>
      </div>
    </Dialog>
  )
}
