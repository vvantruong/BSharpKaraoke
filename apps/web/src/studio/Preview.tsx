import { ArrowsPointingOutIcon, BackwardIcon, PauseIcon, PlayIcon, SpeakerWaveIcon } from '@heroicons/react/24/solid'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ProjectDoc } from '@bsharp/shared'
import { Button } from '@/components/ui/button'
import { clock } from '@/lib/api'
import { usePlaying, useAt, type Transport } from './transport'
import type { Studio } from './useStudio'

type Player = {
  live: (time: number) => void
  seek: (time: number) => Promise<void>
  update: (project: unknown) => Promise<void>
  reloadSpectrum: (version?: string) => Promise<void>
}

export const Preview = ({ studio, transport }: { studio: Studio; transport: Transport }) => {
  const doc = studio.doc as ProjectDoc
  const frame = useRef<HTMLIFrameElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const player = useRef<Player | null>(null)
  const chain = useRef(Promise.resolve())
  const [ready, setReady] = useState(0)
  const [failure, setFailure] = useState('')
  const [guide, setGuide] = useState(0)
  const playing = usePlaying(transport)
  const time = useAt(transport, (at) => clock(at))
  // The AI film is a different script, so switching it needs a fresh page. Everything else updates in place.
  const filmKey = doc.filmSource === 'ai' ? `ai-${doc.version || 0}` : 'studio'
  const [shownKey, setShownKey] = useState(filmKey)
  const { flush } = studio

  useEffect(() => {
    if (filmKey === shownKey) return
    flush().catch(() => undefined).then(() => { player.current = null; setFailure(''); setShownKey(filmKey) })
  }, [filmKey, shownKey, flush])

  useEffect(() => {
    const listen = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return
      if (event.data?.type === 'player-ready') {
        player.current = (frame.current?.contentWindow as unknown as { PLAYER: Player }).PLAYER
        setReady((n) => n + 1)
      }
      if (event.data?.type === 'player-error') setFailure(event.data.message)
    }
    window.addEventListener('message', listen)
    return () => window.removeEventListener('message', listen)
  }, [])

  const latest = useRef(doc)
  latest.current = doc
  const drawn = [...studio.media, ...studio.logos.filter((asset) => asset.id === doc.bar?.logo)]
  const assets = useRef(drawn)
  assets.current = drawn
  const push = useCallback(() => {
    chain.current = chain.current.then(async () => {
      if (!player.current) return
      await player.current.update({
        ...latest.current,
        instrumental: [],
        assets: assets.current.map((asset) => ({ id: asset.id, kind: asset.kind, src: asset.relPath })),
      })
      if (!transport.playing) await player.current.seek(transport.time)
    }).catch((error: Error) => setFailure(error.message))
  }, [transport])

  useEffect(() => {
    if (!ready) return
    const wait = window.setTimeout(push, 60)
    return () => window.clearTimeout(wait)
  }, [doc, studio.assets, ready, push])

  // The page opens with the original's spectrum. A version, or new audio, needs its own.
  const versionId = studio.version?.id || ''
  const heard = useRef({ ready: 0, sound: '' })
  useEffect(() => {
    if (!ready) return
    const sound = `${versionId}:${doc.audio}`
    const fresh = heard.current.ready !== ready
    if (!fresh && heard.current.sound === sound) return
    heard.current = { ready, sound }
    if (!fresh || versionId) player.current?.reloadSpectrum(versionId).then(push)
  }, [doc.audio, versionId, ready, push])

  useEffect(() => transport.onFrame((at, on) => {
    if (on) player.current?.live(at)
    else player.current?.seek(at)
  }), [transport])

  const hasGuide = Boolean(doc.vocalStem && doc.vocalStem !== doc.audio)

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div ref={box} className="relative grid min-h-0 flex-1 place-items-center overflow-hidden bg-black/40 p-3 [container-type:size] sm:p-5">
        <div className="relative aspect-video max-h-full w-full overflow-hidden rounded-lg bg-black shadow-2xl shadow-black/60" style={{ maxWidth: 'min(100%, calc(100cqh * 16 / 9))' }}>
          <iframe key={shownKey} ref={frame} title="Karaoke preview" src={`/media/${studio.id}/karaoke.html?embed=1&v=${shownKey}`} className="pointer-events-none absolute inset-0 size-full" />
          <button type="button" className="absolute inset-0" aria-label={playing ? 'Pause' : 'Play'} disabled={!doc.audio} onClick={transport.toggle} />
          {!ready && !failure ? <p className="absolute inset-0 grid place-items-center text-sm text-mute">Loading preview</p> : null}
          {failure ? <p role="alert" className="absolute inset-x-4 bottom-4 rounded-lg bg-panel p-3 text-sm">The preview stopped: {failure}</p> : null}
        </div>
      </div>
      <div className="flex h-14 shrink-0 items-center gap-2 px-3 sm:px-5">
        <Button variant="ghost" size="icon" aria-label="Back to start" onClick={() => transport.seek(0)}><BackwardIcon className="size-5" /></Button>
        <Button size="icon" className="rounded-full" aria-label={playing ? 'Pause' : 'Play'} disabled={!doc.audio} onClick={transport.toggle}>
          {playing ? <PauseIcon className="size-5" /> : <PlayIcon className="size-5" />}
        </Button>
        <p className="ml-1 text-sm tabular-nums">{time} <span className="text-mute">/ {clock(doc.duration)}</span></p>
        <div className="ml-auto flex items-center gap-2">
          {hasGuide ? (
            <label className="flex items-center gap-2 text-[13px] text-mute" title="Only you hear this. It is not exported.">
              <SpeakerWaveIcon className="size-4" /> <span className="hidden sm:inline">Guide vocal</span>
              <input type="range" className="w-20 sm:w-24" min={0} max={1} step={0.05} value={guide} aria-label="Guide vocal volume" onChange={(event) => { setGuide(Number(event.target.value)); transport.setVocal(Number(event.target.value)) }} />
            </label>
          ) : null}
          <Button variant="ghost" size="icon" aria-label="Full screen" onClick={() => box.current?.requestFullscreen?.()}><ArrowsPointingOutIcon className="size-5" /></Button>
        </div>
      </div>
    </div>
  )
}
