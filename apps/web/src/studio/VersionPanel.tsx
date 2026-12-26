import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from '@headlessui/react'
import { ExclamationTriangleIcon } from '@heroicons/react/20/solid'
import { MicrophoneIcon, MusicalNoteIcon, PlusIcon } from '@heroicons/react/24/outline'
import { useState } from 'react'
import { titleCard, type ProjectDoc, type SongVersion } from '@bsharp/shared'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { clock } from '@/lib/api'
import { cn } from '@/lib/utils'
import { AUDIO } from './AudioPanel'
import { DropZone, Section } from './parts'
import type { Transport } from './transport'
import type { Studio } from './useStudio'

export const versionTrouble = (version: SongVersion) => (
  version.problem === 'no-audio' ? 'Add a backing track in this key.'
    : version.problem === 'length' ? 'The original is a different length now, so the lyrics would drift. Add a new backing track.'
      : version.problem === 'master-changed' ? 'The original\'s backing track changed after this one was added. Listen to check that it still fits.'
        : version.lateBy ? `This track seems to start ${Math.abs(version.lateBy).toFixed(2)} seconds ${version.lateBy > 0 ? 'later' : 'earlier'} than the original. Listen to check the lyrics.` : ''
)

/* Switches between the original and its other keys. */
export const VersionStrip = ({ studio }: { studio: Studio }) => {
  const [adding, setAdding] = useState(false)
  const [subtitle, setSubtitle] = useState('')
  const [error, setError] = useState('')
  const tab = (on: boolean) => cn('flex h-8 shrink-0 items-center gap-1.5 rounded-md px-3 text-[13px] whitespace-nowrap', on ? 'bg-line font-semibold text-text' : 'text-mute hover:text-text')
  const close = () => { setAdding(false); setSubtitle(''); setError('') }
  return (
    <nav aria-label="Versions" className="flex h-11 shrink-0 items-center gap-1 overflow-x-auto border-b border-line bg-panel px-3">
      <button type="button" aria-pressed={!studio.version} className={tab(!studio.version)} onClick={() => studio.openVersion('')}>Original</button>
      {studio.versions.map((version) => (
        <button key={version.id} type="button" aria-pressed={studio.version?.id === version.id} className={tab(studio.version?.id === version.id)} onClick={() => studio.openVersion(version.id)}>
          {version.subtitle || 'No subtitle'}
          {versionTrouble(version) ? <ExclamationTriangleIcon aria-label="needs a look" className="size-4 text-ball" /> : null}
        </button>
      ))}
      <Button variant="ghost" size="sm" className="shrink-0" onClick={() => setAdding(true)}><PlusIcon className="size-4" /> Add version</Button>
      <Dialog open={adding} onClose={close} className="relative z-50">
        <DialogBackdrop className="fixed inset-0 bg-black/65" />
        <div className="fixed inset-0 grid place-items-center p-4">
          <DialogPanel className="w-full max-w-sm rounded-2xl bg-panel p-6">
            <DialogTitle className="text-lg font-semibold">Add a version</DialogTitle>
            <p className="mt-1 text-sm text-mute">Another key of this song. It shares the lyrics and look of the original.</p>
            <form className="mt-4 space-y-4" onSubmit={(event) => {
              event.preventDefault()
              studio.addVersion(subtitle).then(close, (problem: Error) => setError(problem.message))
            }}>
              <label className="block space-y-1.5 text-sm"><span>Subtitle on the title card</span><Input required autoFocus maxLength={80} placeholder="Female key (+3)" value={subtitle} onChange={(event) => setSubtitle(event.target.value)} /></label>
              {error ? <p role="alert" className="text-sm text-[#ff9d92]">{error}</p> : null}
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={close}>Cancel</Button>
                <Button type="submit">Add version</Button>
              </div>
            </form>
          </DialogPanel>
        </div>
      </Dialog>
    </nav>
  )
}

export const VersionPanel = ({ studio, transport, version }: { studio: Studio; transport: Transport; version: SongVersion }) => {
  const doc = studio.doc as ProjectDoc
  const [removing, setRemoving] = useState(false)
  const card = titleCard(doc)
  const vinyl = doc.templateId === 'vinyl'
  const trouble = versionTrouble(version)
  const tracks = [
    { role: 'instrumental' as const, name: 'Backing track', hint: `Same length as the original, ${clock(doc.duration)}`, file: version.audio, icon: MusicalNoteIcon },
    { role: 'vocal' as const, name: 'Guide vocal', hint: 'Optional. Only you hear it.', file: version.vocal, icon: MicrophoneIcon },
  ]
  return (
    <>
      <Section title="Subtitle" aside={card && !vinyl ? <Button variant="ghost" size="sm" onClick={() => transport.seek(card.from + Math.min(1.2, (card.to - card.from) / 2))}>Show it</Button> : null}>
        <Input aria-label="Subtitle" maxLength={80} value={version.subtitle} onChange={(event) => studio.renameVersion(version.id, event.target.value)} />
        <p className={cn('mt-2 text-[13px]', version.subtitle.trim() ? 'text-mute' : 'text-lyric')}>
          {!version.subtitle.trim() ? 'Not saved. A version needs a subtitle.' : doc.hideTitle && !vinyl ? 'You turned the title card off on the original, so the subtitle is not in the video.' : 'Shown on the title card, under the artist.'}
        </p>
      </Section>
      <Section title="Audio">
        <div className="space-y-3">
          {tracks.map((track) => (
            <DropZone key={track.role} studio={studio} role={track.role} accept={AUDIO} className={track.file ? 'border-solid bg-raised' : ''}>
              <span className="flex items-center gap-3 p-4">
                <track.icon className={cn('size-6 shrink-0', track.file ? 'text-lyric' : 'text-mute')} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{track.name}</span>
                  <span className="block truncate text-[13px] text-mute">{track.file ? `${track.file.name} · ${clock(track.file.duration)}` : track.hint}</span>
                </span>
                <span className="text-[13px] font-semibold text-lyric">{track.file ? 'Replace' : 'Choose file'}</span>
              </span>
            </DropZone>
          ))}
        </div>
        {trouble ? <p className="mt-3 text-[13px] text-lyric" role="status">{trouble}</p> : null}
        {version.problem === 'master-changed' ? <Button variant="outline" size="sm" className="mt-2" onClick={() => studio.confirmVersion(version.id)}>It still fits</Button> : null}
      </Section>
      <Section title="Everything else">
        <p className="text-[13px] text-mute">Lyrics, timing, backgrounds, style and equalizer come from the original. Change them there and every version follows.</p>
        <Button variant="outline" className="mt-3 w-full" onClick={() => studio.openVersion('')}>Edit the original</Button>
      </Section>
      <div className="p-4">
        {removing ? (
          <div className="space-y-3 text-[13px]">
            <p>Delete this version and its audio? Videos you already exported stay.</p>
            <div className="flex gap-2">
              <Button variant="ghost" size="sm" onClick={() => setRemoving(false)}>Keep it</Button>
              <Button variant="danger" size="sm" onClick={() => studio.removeVersion(version.id)}>Delete version</Button>
            </div>
          </div>
        ) : <Button variant="ghost" size="sm" onClick={() => setRemoving(true)}>Delete version</Button>}
      </div>
    </>
  )
}
