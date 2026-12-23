import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from '@headlessui/react'
import { ArrowDownTrayIcon, XMarkIcon } from '@heroicons/react/24/outline'
import type { ProjectDoc } from '@bsharp/shared'
import { Button } from '@/components/ui/button'
import { clock } from '@/lib/api'
import { JobStrip } from './parts'
import type { Studio } from './useStudio'

export const ExportDialog = ({ studio, open, onClose }: { studio: Studio; open: boolean; onClose: () => void }) => {
  const doc = studio.doc as ProjectDoc
  const running = studio.active.some((job) => job.type === 'export')
  const done = studio.jobs.filter((job) => job.type === 'export' && job.status === 'done' && job.resultPath)
  const name = `${[doc.artist, doc.title].filter(Boolean).join(' - ')} (Karaoke).mp4`.replace(/[/\\:]/g, '-')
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
          <div className="mt-5">
            <JobStrip studio={studio} types={['export']} labels={{ export: 'Drawing every frame. You can keep working.' }} />
            {!running ? <Button className="w-full" disabled={!doc.audio} onClick={() => studio.startJob('export')}>{done.length ? 'Export again' : 'Export MP4'}</Button> : null}
            {!doc.audio ? <p className="mt-2 text-sm text-mute">Add a backing track first.</p> : null}
          </div>
          {done.length ? (
            <div className="mt-6">
              <h3 className="text-sm font-semibold">Finished videos</h3>
              <ul className="mt-2 divide-y divide-line/60">
                {done.map((job) => (
                  <li key={job.id} className="flex items-center justify-between py-2 text-sm">
                    <span className="text-mute">{new Date(job.updatedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span>
                    <Button asChild variant="outline" size="sm"><a href={studio.url(job.resultPath as string)} download={name}><ArrowDownTrayIcon className="size-4" /> Download</a></Button>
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
