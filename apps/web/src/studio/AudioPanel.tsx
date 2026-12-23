import { MicrophoneIcon, MusicalNoteIcon, ScissorsIcon } from '@heroicons/react/24/outline'
import type { ProjectDoc } from '@bsharp/shared'
import { Button } from '@/components/ui/button'
import { clock } from '@/lib/api'
import { DropZone, JobStrip, Section } from './parts'
import type { Role, Studio } from './useStudio'

export const AUDIO = 'audio/*,.mp3,.wav,.m4a,.flac,.aac,.ogg'

export const AudioPanel = ({ studio, onNext }: { studio: Studio; onNext: () => void }) => {
  const doc = studio.doc as ProjectDoc
  const find = (relPath?: string) => studio.assets.find((asset) => asset.relPath === relPath)
  const song = find(doc.originalAudio)
  const stems: { role: Role; name: string; hint: string; path?: string; icon: typeof MusicalNoteIcon }[] = [
    { role: 'instrumental', name: 'Backing track', hint: 'Plays in the finished video', path: doc.instrumentalStem, icon: MusicalNoteIcon },
    { role: 'vocal', name: 'Vocal', hint: 'Used to time the lyrics. Not in the video.', path: doc.vocalStem, icon: MicrophoneIcon },
  ]
  return (
    <>
      <Section title="Stems">
        <div className="space-y-3">
          {stems.map((stem) => {
            const asset = find(stem.path)
            const length = asset?.durationMs ? ` · ${clock(asset.durationMs / 1000)}` : ''
            return (
              <DropZone key={stem.role} studio={studio} role={stem.role} accept={AUDIO} className={asset ? 'border-solid bg-raised' : ''}>
                <span className="flex items-center gap-3 p-4">
                  <stem.icon className={asset ? 'size-6 shrink-0 text-lyric' : 'size-6 shrink-0 text-mute'} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{stem.name}</span>
                    <span className="block truncate text-[13px] text-mute">{asset ? asset.originalName + length : stem.hint}</span>
                  </span>
                  <span className="text-[13px] font-semibold text-lyric">{asset ? 'Replace' : 'Choose file'}</span>
                </span>
              </DropZone>
            )
          })}
        </div>
      </Section>
      <Section title="Only have the full song?">
        <DropZone studio={studio} role="song" accept={AUDIO}>
          <span className="flex items-center gap-3 p-4">
            <ScissorsIcon className="size-6 shrink-0 text-mute" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">{song ? song.originalName : 'Upload the mixed song'}</span>
              <span className="block text-[13px] text-mute">The voice and band can be split for you</span>
            </span>
          </span>
        </DropZone>
        <div className="mt-3">
          <JobStrip studio={studio} types={['separate']} labels={{ separate: 'Splitting voice and band. A full song can take a few minutes.' }} />
          {song && !studio.active.some((job) => job.type === 'separate') ? (
            <Button variant="outline" className="w-full" onClick={() => studio.startJob('separate')}>{doc.vocalStem ? 'Split again and replace both stems' : 'Split into stems'}</Button>
          ) : null}
        </div>
      </Section>
      {doc.audio ? <div className="p-4"><Button className="w-full" onClick={onNext}>{doc.lyrics.length ? 'Go to lyrics' : 'Next: add lyrics'}</Button></div> : null}
    </>
  )
}
