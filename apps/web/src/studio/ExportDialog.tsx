import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from '@headlessui/react'
import { ArrowDownTrayIcon, XMarkIcon } from '@heroicons/react/24/outline'
import type { ProjectDoc } from '@bsharp/shared'
import { Button } from '@/components/ui/button'
import { clock } from '@/lib/api'
import { Progress } from './parts'
import type { Job, Studio } from './useStudio'
import { versionTrouble } from './VersionPanel'

const versionOf = (job: Job) => job.params?.versionId || ''

export const ExportDialog = ({ studio, open, onClose }: { studio: Studio; open: boolean; onClose: () => void }) => {
  const doc = studio.master as ProjectDoc
  const rows = [
    { id: '', name: studio.versions.length ? doc.subtitle || 'Original' : doc.title, ready: Boolean(doc.audio), note: doc.audio ? '' : 'Add a backing track first.' },
    ...studio.versions.map((version) => ({ id: version.id, name: version.subtitle, ready: !['no-audio', 'length'].includes(version.problem || ''), note: versionTrouble(version) })),
  ]
  const exports = studio.jobs.filter((job) => job.type === 'export')
  const running = (id: string) => studio.active.find((job) => job.type === 'export' && versionOf(job) === id)
  const done = exports.filter((job) => job.status === 'done' && job.resultPath)
  const waiting = rows.filter((row) => row.ready && !running(row.id))
  const stuck = studio.active.every((job) => job.status === 'queued') && studio.active.some((job) => job.type === 'export' && Date.now() - Date.parse(job.createdAt) > 9000)
  const label = (id: string) => (id ? studio.versions.find((version) => version.id === id)?.subtitle || 'Deleted version' : doc.subtitle || '')
  const fileName = (id: string) => `${[doc.artist, doc.title, label(id)].filter(Boolean).join(' - ')} (Karaoke).mp4`.replace(/[/\\:]/g, '-')
  const exportAll = async () => { for (const row of waiting) await studio.startJob('export', row.id) }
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
          <p className="mt-1 text-sm text-mute">MP4, 1920 × 1080, {clock(doc.duration)} long, with the backing track as sound.</p>
          {gaps.map((gap) => <p key={String(gap)} className="mt-3 text-sm text-lyric">{gap}</p>)}
          <ul className="mt-5 divide-y divide-line/60 rounded-xl border border-line">
            {rows.map((row) => {
              const job = running(row.id)
              const again = done.some((item) => versionOf(item) === row.id)
              return (
                <li key={row.id} className="px-4 py-3 text-sm">
                  <div className="flex items-center gap-3">
                    <span className="min-w-0 flex-1 truncate font-medium">{row.name}</span>
                    {job
                      ? <><span className="text-[13px] text-mute" role="status">{job.status === 'queued' ? 'Waiting' : `${Math.round(job.progress * 100)}%`}</span><Button variant="ghost" size="sm" aria-label={`Cancel ${row.name}`} onClick={() => studio.cancelJob(job.id)}>Cancel</Button></>
                      : <Button size="sm" variant={rows.length > 1 ? 'outline' : 'default'} aria-label={`Export ${row.name}`} disabled={!row.ready} onClick={() => studio.startJob('export', row.id)}>{again ? 'Export again' : 'Export'}</Button>}
                  </div>
                  {job?.status === 'running' ? <span className="mt-2 block"><Progress value={job.progress} /></span> : null}
                  {row.note ? <p className="mt-1 text-[13px] text-lyric">{row.note}</p> : null}
                </li>
              )
            })}
          </ul>
          {rows.length > 1 && waiting.length ? <Button className="mt-3 w-full" onClick={exportAll}>{waiting.length === rows.length ? `Export all ${rows.length}` : `Export the other ${waiting.length}`}</Button> : null}
          {rows.some((row) => running(row.id)) ? <p className="mt-3 text-[13px] text-mute">Videos are made one at a time. You can keep working.</p> : null}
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
                    </span>
                    <Button asChild variant="outline" size="sm"><a href={studio.url(job.resultPath as string)} download={fileName(versionOf(job))}><ArrowDownTrayIcon className="size-4" /> Download</a></Button>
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
