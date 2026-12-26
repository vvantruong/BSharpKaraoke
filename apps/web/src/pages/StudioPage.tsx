import { CheckIcon, ChevronLeftIcon, ExclamationTriangleIcon, XMarkIcon } from '@heroicons/react/20/solid'
import { ChartBarIcon, LanguageIcon, MusicalNoteIcon, PhotoIcon, SwatchIcon } from '@heroicons/react/24/outline'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { AudioPanel } from '@/studio/AudioPanel'
import { CropDialog } from '@/studio/CropDialog'
import { ExportDialog } from '@/studio/ExportDialog'
import { LyricsPanel, type WordPick } from '@/studio/LyricsPanel'
import { Preview } from '@/studio/Preview'
import { ScenePanel } from '@/studio/ScenePanel'
import { removeScene } from '@/studio/scenes'
import { EqualizerPanel, StylePanel } from '@/studio/StylePanel'
import { Timeline } from '@/studio/Timeline'
import { Transport } from '@/studio/transport'
import { VersionPanel, VersionStrip } from '@/studio/VersionPanel'
import { useStudio } from '@/studio/useStudio'

const tabs = [
  { id: 'audio', name: 'Audio', icon: MusicalNoteIcon },
  { id: 'lyrics', name: 'Lyrics', icon: LanguageIcon },
  { id: 'scenes', name: 'Backgrounds', icon: PhotoIcon },
  { id: 'style', name: 'Style', icon: SwatchIcon },
  { id: 'equalizer', name: 'Equalizer', icon: ChartBarIcon },
] as const
type Tab = typeof tabs[number]['id']

export const StudioPage = () => {
  const { id = '' } = useParams()
  return <Workspace key={id} id={id} />
}

const typing = (target: EventTarget | null) => target instanceof HTMLElement && (target.isContentEditable || target.matches('textarea, select, input:not([type="range"]):not([type="checkbox"])'))

const Workspace = ({ id }: { id: string }) => {
  const studio = useStudio(id)
  const { doc } = studio
  const [transport] = useState(() => new Transport())
  const [tab, setTab] = useState<Tab | null>(null)
  const [pick, setPick] = useState<WordPick>(null)
  const [scene, setScene] = useState<string | null>(null)
  const [cropping, setCropping] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const features = useQuery({ queryKey: ['features'], queryFn: () => api<{ ai: boolean }>('/api/features'), staleTime: Infinity })
  const ai = Boolean(features.data?.ai)

  useEffect(() => () => transport.destroy(), [transport])

  useEffect(() => {
    if (!doc) return
    const url = (path?: string) => (path ? `/media/${id}/${path}` : '')
    transport.load(url(doc.audio || doc.vocalStem), doc.vocalStem && doc.vocalStem !== doc.audio ? url(doc.vocalStem) : '', doc.duration)
  }, [doc?.audio, doc?.vocalStem, doc?.duration, id, transport]) // eslint-disable-line

  // Open where the work is.
  useEffect(() => {
    if (!doc || tab) return
    setTab(!doc.audio ? 'audio' : !doc.lyrics.length ? 'lyrics' : !studio.media.length ? 'scenes' : 'style')
  }, [doc, tab, studio.media.length])

  // A picked word or scene belongs to the original.
  useEffect(() => { setPick(null); setScene(null) }, [studio.version?.id])

  const state = useRef({ studio, scene, cropping })
  state.current = { studio, scene, cropping }
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (typing(event.target)) return
      const { studio: now, scene: chosen, cropping: busy } = state.current
      if (busy) return
      if (event.code === 'Space' && !(event.target instanceof HTMLInputElement)) {
        event.preventDefault()
        transport.toggle()
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z' && !now.lyricsLocked) {
        event.preventDefault()
        if (event.shiftKey) now.redo()
        else now.undo()
      }
      if ((event.key === 'Delete' || event.key === 'Backspace') && chosen && now.doc) {
        event.preventDefault()
        now.change({ shots: removeScene(now.doc.shots, chosen, now.doc.duration) })
        setScene(null)
      }
    }
    // Buttons fire on keyup of Space, which would undo the toggle.
    const release = (event: KeyboardEvent) => { if (event.code === 'Space' && event.target instanceof HTMLButtonElement) event.preventDefault() }
    window.addEventListener('keydown', press)
    window.addEventListener('keyup', release)
    return () => { window.removeEventListener('keydown', press); window.removeEventListener('keyup', release) }
  }, [transport])

  if (studio.error) return (
    <div className="grid h-full place-items-center text-center"><div><p className="mb-4">{studio.error.message}</p><Button asChild variant="outline"><Link to="/">Back to your songs</Link></Button></div></div>
  )
  if (!doc) return <div className="grid h-full place-items-center text-sm text-mute">Opening your song</div>

  const done: Record<Tab, boolean> = {
    audio: Boolean(doc.audio),
    lyrics: doc.lyrics.length > 0,
    scenes: studio.media.length > 0,
    style: false,
    equalizer: false,
  }
  const { version } = studio
  const pickWord = (next: WordPick) => { if (version) return; setPick(next); if (next) { setScene(null); setTab('lyrics') } }
  const pickScene = (next: string | null) => { if (version) return; setScene(next); if (next) { setPick(null); setTab('scenes') } }

  return (
    <div className="flex min-h-full flex-col lg:h-dvh lg:min-h-0">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line bg-panel pr-3">
        <Link to="/" aria-label="Your songs" className="grid h-full w-12 place-items-center text-mute hover:text-text lg:w-[76px]"><ChevronLeftIcon className="size-6" /></Link>
        <input aria-label="Song title" readOnly={Boolean(version)} className="h-9 min-w-0 flex-[0_1_18rem] rounded-md bg-transparent px-2 font-semibold hover:bg-raised focus:bg-ink focus:outline-none" value={doc.title} onChange={(event) => studio.change({ title: event.target.value }, 'title')} />
        <input aria-label="Artist" readOnly={Boolean(version)} placeholder="Artist" className="hidden h-9 min-w-0 flex-[0_1_14rem] rounded-md bg-transparent px-2 text-sm text-mute hover:bg-raised focus:bg-ink focus:text-text focus:outline-none sm:block" value={doc.artist} onChange={(event) => studio.change({ artist: event.target.value }, 'artist')} />
        <span className="ml-auto text-[13px] text-mute" role="status">
          {studio.saveState === 'failed' ? <Button variant="danger" size="sm" onClick={() => studio.flush().catch(() => undefined)}>Not saved. Try again</Button> : studio.saveState === 'saving' ? 'Saving' : 'Saved'}
        </span>
        <Button size="sm" className="ml-2 h-9 px-4" onClick={() => setExporting(true)}>{studio.active.some((job) => job.type === 'export') ? 'Exporting' : 'Export'}</Button>
      </header>
      {studio.master?.audio ? <VersionStrip studio={studio} /> : null}

      <div className="flex min-h-0 flex-1 flex-col-reverse lg:flex-row">
        <nav aria-label="Studio" className="sticky bottom-0 z-30 flex shrink-0 border-t border-line bg-panel lg:static lg:w-[76px] lg:flex-col lg:border-t-0 lg:border-r lg:py-2">
          {tabs.map((item) => (
            <button key={item.id} type="button" disabled={Boolean(version)} title={version ? 'Shared with the original' : undefined} aria-current={tab === item.id && !version ? 'page' : undefined} onClick={() => setTab(item.id)}
              className={cn('relative flex h-16 flex-1 flex-col items-center justify-center gap-1 text-[11px] lg:flex-none', version ? 'text-mute opacity-40' : tab === item.id ? 'text-lyric' : 'text-mute hover:text-text')}>
              <span className="relative">
                <item.icon className="size-6" />
                {done[item.id] ? <CheckIcon aria-label="added" className="absolute -top-1 -right-2.5 size-3.5 rounded-full bg-scene text-ink" /> : null}
              </span>
              {item.name}
            </button>
          ))}
        </nav>
        <aside data-panel className="shrink-0 border-line bg-panel lg:w-[348px] lg:overflow-y-auto lg:border-r">
          {version ? <VersionPanel key={version.id} studio={studio} transport={transport} version={version} /> : null}
          {!version && tab === 'audio' ? <AudioPanel studio={studio} onNext={() => setTab('lyrics')} /> : null}
          {!version && tab === 'lyrics' ? <LyricsPanel studio={studio} transport={transport} ai={ai} pick={pick} onPick={pickWord} /> : null}
          {!version && tab === 'scenes' ? <ScenePanel studio={studio} transport={transport} selected={scene} onSelect={pickScene} onCrop={setCropping} /> : null}
          {!version && tab === 'style' ? <StylePanel studio={studio} transport={transport} ai={ai} /> : null}
          {!version && tab === 'equalizer' ? <EqualizerPanel studio={studio} /> : null}
        </aside>
        <main className="flex min-w-0 flex-1 flex-col">
          <div className="h-[calc(100vw*9/16+5.5rem)] max-h-[70vh] min-h-0 lg:h-auto lg:max-h-none lg:flex-1"><Preview studio={studio} transport={transport} /></div>
          <Timeline studio={studio} transport={transport} pick={version ? null : pick} onPick={pickWord} scene={version ? null : scene} onScene={pickScene} onTitle={() => { if (!version) setTab('style') }} onCrop={setCropping} />
        </main>
      </div>

      {studio.notice ? (
        <div role={studio.notice.bad ? 'alert' : 'status'} className="fixed bottom-20 left-1/2 z-50 flex max-w-[92vw] -translate-x-1/2 items-center gap-3 rounded-xl border border-line bg-raised py-2.5 pr-2 pl-4 text-sm shadow-xl lg:bottom-6">
          {studio.notice.bad ? <ExclamationTriangleIcon className="size-5 shrink-0 text-ball" /> : <CheckIcon className="size-5 shrink-0 text-scene" />}
          {studio.notice.text}
          <Button variant="ghost" size="icon" className="size-8" aria-label="Dismiss" onClick={studio.dismiss}><XMarkIcon className="size-5" /></Button>
        </div>
      ) : null}
      <CropDialog studio={studio} sceneId={version ? null : cropping} onClose={() => setCropping(null)} />
      <ExportDialog studio={studio} open={exporting} onClose={() => setExporting(false)} />
    </div>
  )
}
