import { ArrowUturnLeftIcon, ArrowUturnRightIcon, MagnifyingGlassMinusIcon, MagnifyingGlassPlusIcon, ViewfinderCircleIcon } from '@heroicons/react/24/outline'
import { useQuery } from '@tanstack/react-query'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { MIN_TITLE, r2, titleCard, type LyricLine, type ProjectDoc, type Shot, type TitleTime } from '@bsharp/shared'
import { Button } from '@/components/ui/button'
import { api, clock } from '@/lib/api'
import { cn } from '@/lib/utils'
import { LINE_TYPE, type WordPick } from './LyricsPanel'
import { dragWord, lineEnd, lineStart, needsCheck, placeLine, slideLine, type WordEdge } from './lyrics-edit'
import { hasFiles } from './parts'
import { MEDIA_TYPE, Thumb } from './ScenePanel'
import { dragStrip, patchScene, sceneNumber, type StripEdge } from './scenes'
import type { Transport } from './transport'
import type { Studio } from './useStudio'

type Props = {
  studio: Studio
  transport: Transport
  pick: WordPick
  onPick: (pick: WordPick) => void
  scene: string | null
  onScene: (id: string | null) => void
  onTitle: () => void
  onCrop: (id: string) => void
}

const LABEL = 92

/* Follow the pointer until it lifts. A press that never moves is a click. */
const track = (event: ReactPointerEvent, move: (dx: number, event: PointerEvent) => void, done?: (moved: boolean, event: PointerEvent) => void) => {
  const start = event.clientX
  let moved = false
  const onMove = (next: PointerEvent) => {
    if (!moved && Math.abs(next.clientX - start) < 3) return
    moved = true
    move(next.clientX - start, next)
  }
  const onUp = (next: PointerEvent) => {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onUp)
    done?.(moved, next)
  }
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onUp)
}

export const Timeline = ({ studio, transport, pick, onPick, scene, onScene, onTitle, onCrop }: Props) => {
  const doc = studio.doc as ProjectDoc
  const { lyrics, shots } = doc
  const duration = doc.duration || shots[shots.length - 1]?.to || 0
  const section = useRef<HTMLElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const head = useRef<HTMLDivElement>(null)
  // Set while the user looks at another part of the song, so playback does not pull the view back.
  const away = useRef(false)
  const last = useRef({ time: transport.time, playing: transport.playing })
  const [view, setView] = useState({ left: 0, width: 900 })
  const [pps, setPps] = useState(64)
  const [snap, setSnap] = useState(true)
  const [ripple, setRipple] = useState(false)
  const [target, setTarget] = useState<string | null>(null)
  const [held, setHeld] = useState<string | null>(null)
  const [ghost, setGhost] = useState<number | null>(null)
  const locked = studio.lyricsLocked
  const stem = doc.vocalStem ? 'vocal' : 'backing'
  const wave = useQuery({
    queryKey: ['peaks', studio.id, doc.vocalStem || doc.audio],
    queryFn: () => api<{ rate: number; peaks: number[] }>(`/api/projects/${studio.id}/peaks/${stem}`),
    enabled: Boolean(doc.vocalStem || doc.audio),
    staleTime: Infinity,
  })
  const width = Math.max(view.width - LABEL, duration * pps)

  /* Moments the voice comes in, for snapping. */
  const onsets = useMemo(() => {
    const { peaks = [], rate = 50 } = wave.data || {}
    const found: number[] = []
    for (let i = 3; i < peaks.length - 2; i += 1) {
      const rise = peaks[i + 1] - peaks[i - 2]
      if (rise > 18 && peaks[i - 2] < peaks[i + 1] * 0.55 && (!found.length || i / rate - found[found.length - 1] > 0.12)) found.push((i - 1) / rate)
    }
    return found
  }, [wave.data])

  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    const read = () => setView({ left: el.scrollLeft, width: el.clientWidth })
    read()
    const observer = new ResizeObserver(read)
    observer.observe(el)
    el.addEventListener('scroll', read, { passive: true })
    return () => { observer.disconnect(); el.removeEventListener('scroll', read) }
  }, [])

  /* Only the visible stretch is drawn, so long songs stay sharp at any zoom. */
  useEffect(() => {
    const el = canvas.current
    if (!el) return
    const w = Math.max(1, view.width - LABEL)
    const h = 44
    const ratio = window.devicePixelRatio || 1
    el.width = w * ratio
    el.height = h * ratio
    const ctx = el.getContext('2d')
    if (!ctx) return
    ctx.scale(ratio, ratio)
    ctx.fillStyle = '#8f83a8'
    const { peaks = [], rate = 50 } = wave.data || {}
    if (!peaks.length) return
    for (let x = 0; x < w; x += 2) {
      const a = Math.floor(((view.left + x) / pps) * rate)
      const b = Math.max(a + 1, Math.floor(((view.left + x + 2) / pps) * rate))
      let peak = 0
      for (let i = a; i < b && i < peaks.length; i += 1) peak = Math.max(peak, peaks[i])
      const tall = Math.max(1, (peak / 100) * (h - 4))
      ctx.fillRect(x, (h - tall) / 2, 1.4, tall)
    }
  }, [view, pps, wave.data])

  useEffect(() => {
    const place = (time: number, playing: boolean, first = false) => {
      if (head.current) head.current.style.transform = `translateX(${time * pps}px)`
      const el = scroller.current
      // Starting playback or jumping to another moment brings the playhead back into view.
      if ((playing && !last.current.playing) || Math.abs(time - last.current.time) > 0.4) away.current = false
      last.current = { time, playing }
      if (first || !el) return
      const x = time * pps - el.scrollLeft
      const room = el.clientWidth - LABEL
      if (x >= 0 && x <= room * 0.85) away.current = false
      if (away.current) return
      if (x > room * (playing ? 0.85 : 1) || x < 0) el.scrollLeft = Math.max(0, time * pps - room * 0.15)
    }
    place(transport.time, false, true)
    return transport.onFrame((time, playing) => place(time, playing))
  }, [pps, transport])

  /* Bring a picked word or scene into view. */
  const reveal = useCallback((from: number) => {
    const el = scroller.current
    if (!el) return
    const x = from * pps
    if (x < el.scrollLeft + 20 || x > el.scrollLeft + el.clientWidth - LABEL - 80) el.scrollTo({ left: Math.max(0, x - 160), behavior: 'smooth' })
  }, [pps])
  useEffect(() => {
    const word = pick && lyrics[pick.li]?.w[pick.wi]
    if (word && !transport.playing) reveal(word.fs)
  }, [pick]) // eslint-disable-line

  const zoom = (next: number) => {
    const value = Math.min(220, Math.max(4, next))
    const el = scroller.current
    const x = el ? transport.time * pps - el.scrollLeft : 0
    const half = el ? (el.clientWidth - LABEL) / 2 : 0
    const middle = el ? (el.scrollLeft + half) / pps : 0
    setPps(value)
    // Zooms around the playhead, or around the middle when the view was dragged away from it.
    requestAnimationFrame(() => { if (el) el.scrollLeft = away.current ? middle * value - half : transport.time * value - Math.min(Math.max(x, 60), el.clientWidth / 2) })
  }

  /* The wheel slides along the song, and zooms with Ctrl or Cmd held. React's own wheel handler cannot stop the
     browser from zooming the page, so this listens directly. */
  const onWheel = useRef<(event: WheelEvent) => void>(() => undefined)
  onWheel.current = (event) => {
    const el = scroller.current
    if (!el) return
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault()
      if (event.deltaY) zoom(pps * (event.deltaY > 0 ? 0.88 : 1.14))
      return
    }
    // Wheels count in pixels, lines or pages. A trackpad's sideways swipe wins over its small up and down drift.
    const unit = event.deltaMode === 1 ? 32 : event.deltaMode === 2 ? el.clientWidth : 1
    const by = (Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY) * unit
    if (!by) return
    event.preventDefault()
    away.current = true
    el.scrollLeft += by
  }
  useEffect(() => {
    const el = section.current
    if (!el) return
    const turn = (event: WheelEvent) => onWheel.current(event)
    el.addEventListener('wheel', turn, { passive: false })
    return () => el.removeEventListener('wheel', turn)
  }, [])

  const timeAt = (clientX: number) => {
    const el = scroller.current
    if (!el) return 0
    return Math.max(0, Math.min(duration, (clientX - el.getBoundingClientRect().left - LABEL + el.scrollLeft) / pps))
  }

  const snapped = (time: number) => {
    if (!snap) return time
    const reach = 7 / pps
    let best = time
    let gap = reach
    const consider = (point: number) => {
      const d = Math.abs(point - time)
      if (d < gap) { gap = d; best = point }
    }
    consider(transport.time)
    onsets.forEach(consider)
    return best
  }

  const scrub = (event: ReactPointerEvent) => {
    if (event.button) return
    transport.seek(timeAt(event.clientX))
    track(event, (_, next) => transport.seek(timeAt(next.clientX)))
  }

  /* Slides the view and leaves the playhead where it is. On the ruler, a click without a drag still moves the playhead. */
  const pan = (event: ReactPointerEvent, click = false) => {
    const el = scroller.current
    if (event.button || !el) return
    const from = el.scrollLeft
    track(event, (dx) => {
      away.current = true
      el.scrollLeft = from - dx
    }, (moved, up) => { if (!moved && click && up.type === 'pointerup') transport.seek(timeAt(up.clientX)) })
  }

  const grabWord = (event: ReactPointerEvent, li: number, wi: number, edge: WordEdge) => {
    event.stopPropagation()
    if (event.button) return
    onPick({ li, wi })
    if (locked) return
    const base = lyrics
    const word = base[li].w[wi]
    const from = edge === 'end' ? word.fe : word.fs
    const key = `word-${li}-${wi}-${event.timeStamp}`
    track(event, (dx) => studio.change({ lyrics: dragWord(base, [li, wi], edge, snapped(from + dx / pps) - from, duration) }, key), (moved) => {
      if (!moved && !transport.playing) transport.seek(word.fs)
    })
  }

  const grabLine = (event: ReactPointerEvent, li: number) => {
    event.stopPropagation()
    if (event.button) return
    onPick({ li, wi: 0 })
    if (locked) return
    const base = lyrics
    const from = lineStart(base[li])
    const key = `line-${li}-${event.timeStamp}`
    const carry = ripple !== event.altKey
    track(event, (dx) => studio.change({ lyrics: slideLine(base, li, snapped(from + dx / pps) - from, duration, carry) }, key), (moved) => {
      if (!moved && !transport.playing) transport.seek(from)
    })
  }

  /* Drag a picture to move it, or one of its ends to change how long it shows. */
  const grabStrip = (event: ReactPointerEvent, shot: Shot, edge: StripEdge) => {
    event.stopPropagation()
    if (event.button) return
    const base = shots
    const length = shot.to - shot.from
    const origin = edge === 'end' ? shot.to : shot.from
    const others = base.filter((item) => item.plate && item.id !== shot.id).flatMap((item) => [item.from, item.to])
    const points = [0, duration, ...others, ...lyrics.map(lineStart), transport.time]
    const key = `strip-${edge}-${event.timeStamp}`
    const near = (time: number) => (snap ? points.reduce<number | null>((best, point) => {
      const gap = Math.abs(point - time)
      return gap < 7 / pps && (best === null || gap < Math.abs(best - time)) ? point : best
    }, null) : null)
    track(event, (dx) => {
      if (!shot.plate) return
      let time = origin + dx / pps
      const start = near(time)
      const end = edge === 'move' ? near(time + length) : null
      if (start !== null) time = start
      else if (end !== null) time = end - length
      setHeld(shot.id)
      studio.change({ shots: dragStrip(base, shot.id, edge, time, duration) }, key)
    }, (moved, up) => {
      setHeld(null)
      onScene(shot.id)
      if (!moved && edge === 'move' && !transport.playing) transport.seek(timeAt(up.clientX))
      if (moved && edge === 'move' && shot.plate && length > duration - 0.05) studio.say('This picture fills the whole song. Drag one of its ends in first, then you can move it.')
    })
  }
  const nudgeStrip = (event: React.KeyboardEvent, shot: Shot) => {
    if (event.key === 'Enter') onScene(shot.id)
    const by = event.key === 'ArrowLeft' ? -0.1 : event.key === 'ArrowRight' ? 0.1 : 0
    if (!by || !shot.plate) return
    event.preventDefault()
    studio.change({ shots: event.shiftKey ? dragStrip(shots, shot.id, 'end', shot.to + by, duration) : dragStrip(shots, shot.id, 'move', shot.from + by, duration) }, `strip-nudge-${shot.id}`)
  }

  // The vinyl look prints the title for the whole song, and an AI film draws its own.
  const card = doc.templateId === 'vinyl' || doc.filmSource === 'ai' ? null : titleCard(doc)
  const placeTitle = (base: TitleTime, edge: WordEdge, by: number): TitleTime => {
    const { from, to } = base
    const next = edge === 'start' ? { from: Math.max(0, Math.min(to - MIN_TITLE, from + by)), to }
      : edge === 'end' ? { from, to: Math.min(duration, Math.max(from + MIN_TITLE, to + by)) }
        : { from: from + Math.max(-from, Math.min(duration - to, by)), to: to + Math.max(-from, Math.min(duration - to, by)) }
    return { from: r2(next.from), to: r2(next.to) }
  }
  const grabTitle = (event: ReactPointerEvent, edge: WordEdge) => {
    event.stopPropagation()
    if (event.button || !card) return
    const base = card
    const held = edge === 'end' ? base.to : base.from
    const points = [...shots.map((shot) => shot.from), ...lyrics.map(lineStart), transport.time]
    const key = `title-${edge}-${event.timeStamp}`
    track(event, (dx) => {
      const time = held + dx / pps
      const near = snap ? points.find((point) => Math.abs(point - time) < 7 / pps) : undefined
      studio.change({ titleTime: placeTitle(base, edge, (near ?? time) - held) }, key)
    }, (moved) => {
      if (moved) return
      onTitle()
      if (!transport.playing) transport.seek(base.from + Math.min(1.2, (base.to - base.from) / 2))
    })
  }
  const nudgeTitle = (event: React.KeyboardEvent) => {
    if (event.key === 'Enter') onTitle()
    const by = event.key === 'ArrowLeft' ? -0.1 : event.key === 'ArrowRight' ? 0.1 : 0
    if (!by || !card) return
    event.preventDefault()
    studio.change({ titleTime: placeTitle(card, event.shiftKey ? 'end' : 'move', by) }, 'title-nudge')
  }

  // An upload takes a while, and the scenes may have changed by the time it lands.
  const latestShots = useRef(shots)
  latestShots.current = shots
  const dropOnScene = async (event: DragEvent, shot: Shot) => {
    event.preventDefault()
    event.stopPropagation()
    setTarget(null)
    let asset: string | undefined = event.dataTransfer.getData(MEDIA_TYPE)
    if (!asset && event.dataTransfer.files.length) asset = (await studio.addFiles(Array.from(event.dataTransfer.files), 'media'))?.[0]
    if (!asset) return
    studio.change({ shots: patchScene(latestShots.current, shot.id, { plate: asset, clipStart: 0, ...(shot.plate === asset ? {} : { crop: undefined }) }) })
    onScene(shot.id)
  }

  const nudge = (event: React.KeyboardEvent, li: number, wi: number) => {
    const by = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0
    if (!by || locked) return
    event.preventDefault()
    studio.change({ lyrics: dragWord(lyrics, [li, wi], event.shiftKey ? 'end' : 'move', by * 0.02, duration) }, `nudge-${li}-${wi}`)
  }

  const from = view.left / pps - 2
  const to = (view.left + view.width) / pps + 2
  const step = [1, 2, 5, 10, 15, 30, 60].find((size) => size * pps > 62) || 60
  const ticks: number[] = []
  for (let t = Math.max(0, Math.floor(from / step) * step); t <= Math.min(duration, to); t += step) ticks.push(t)
  const seen = (line: LyricLine) => lineEnd(line) > from && lineStart(line) < to

  const lyricDrop = {
    onDragOver: (event: DragEvent) => {
      if (locked || !event.dataTransfer.types.includes(LINE_TYPE)) return
      event.preventDefault()
      setGhost(snapped(timeAt(event.clientX)))
    },
    onDragLeave: () => setGhost(null),
    onDrop: (event: DragEvent) => {
      event.preventDefault()
      setGhost(null)
      const value = event.dataTransfer.getData(LINE_TYPE)
      if (value === '') return
      const line = lyrics[Number(value)]
      const at = snapped(timeAt(event.clientX))
      const next = placeLine(lyrics, Number(value), at, duration)
      studio.change({ lyrics: next })
      onPick({ li: Math.max(0, next.findIndex((item) => item.text === line.text && Math.abs(lineStart(item) - at) < 3)), wi: 0 })
    },
  }

  const label = 'sticky left-0 z-20 flex shrink-0 items-center border-r border-line bg-panel pl-3 text-xs text-mute'

  return (
    <section ref={section} aria-label="Timeline" className="flex shrink-0 flex-col border-t border-line bg-panel select-none">
      <div className="flex h-10 cursor-grab touch-none items-center gap-1 px-2 text-[13px] active:cursor-grabbing" onPointerDown={(event) => { if (!(event.target as Element).closest('button, label')) pan(event) }}>
        <Button variant="ghost" size="icon" className="size-8" aria-label="Undo" title="Undo" disabled={!studio.canUndo || locked} onClick={studio.undo}><ArrowUturnLeftIcon className="size-4" /></Button>
        <Button variant="ghost" size="icon" className="size-8" aria-label="Redo" title="Redo" disabled={!studio.canRedo || locked} onClick={studio.redo}><ArrowUturnRightIcon className="size-4" /></Button>
        <label className="ml-2 flex items-center gap-1.5 text-mute"><input type="checkbox" className="accent-ball" checked={snap} onChange={(event) => setSnap(event.target.checked)} /> Snap<span className="hidden md:inline"> to the voice</span></label>
        <label className="ml-3 flex items-center gap-1.5 text-mute" title="Dragging a line carries every later line with it"><input type="checkbox" className="accent-ball" checked={ripple} onChange={(event) => setRipple(event.target.checked)} /> Carry later lines</label>
        <div className="ml-auto flex items-center">
          <Button variant="ghost" size="icon" className="size-8" aria-label="Zoom out" onClick={() => zoom(pps / 1.5)}><MagnifyingGlassMinusIcon className="size-4" /></Button>
          <Button variant="ghost" size="sm" onClick={() => zoom((view.width - LABEL - 10) / Math.max(1, duration))}>Fit</Button>
          <Button variant="ghost" size="icon" className="size-8" aria-label="Zoom in" onClick={() => zoom(pps * 1.5)}><MagnifyingGlassPlusIcon className="size-4" /></Button>
        </div>
      </div>
      <div ref={scroller} className="relative overflow-x-auto overflow-y-hidden overscroll-x-contain">
        <div className="relative" style={{ width: width + LABEL }}>
          <div className="flex h-6">
            <div className={label} style={{ width: LABEL }} />
            <div title="Drag to slide the timeline, click to move the playhead" className="relative flex-1 cursor-grab touch-none active:cursor-grabbing" onPointerDown={(event) => pan(event, true)}>
              {ticks.map((t) => <span key={t} className="absolute top-0 bottom-0 border-l border-line pl-1 text-[11px] leading-6 text-mute tabular-nums" style={{ left: t * pps }}>{clock(t)}</span>)}
            </div>
          </div>

          {card ? (
            <div className="flex h-8">
              <div className={label} style={{ width: LABEL }}>Title</div>
              <div className="relative flex-1">
                <button type="button" aria-label={`Title card, ${clock(card.from)} to ${clock(card.to)}. Arrow keys move it, with Shift they change its length.`} title="Drag to move the title card, drag an end to change how long it shows"
                  className="absolute inset-y-1 cursor-grab touch-none overflow-hidden rounded-md bg-text/15 px-2 text-left text-xs whitespace-nowrap hover:bg-text/25 active:cursor-grabbing"
                  style={{ left: card.from * pps, width: Math.max(6, (card.to - card.from) * pps) }}
                  onPointerDown={(event) => grabTitle(event, 'move')} onKeyDown={nudgeTitle}>
                  {(card.to - card.from) * pps > 40 ? <span className="sticky left-[98px]">{doc.title}</span> : null}
                  <span className="absolute inset-y-0 left-0 w-1.5 cursor-col-resize border-l-2 border-text/60" onPointerDown={(event) => grabTitle(event, 'start')} />
                  <span className="absolute inset-y-0 right-0 w-2 cursor-col-resize border-r-2 border-text/60" onPointerDown={(event) => grabTitle(event, 'end')} />
                </button>
              </div>
            </div>
          ) : null}

          <div className="flex h-14">
            <div className={label} style={{ width: LABEL }}>Backgrounds</div>
            <div className="relative flex-1">
              {duration ? shots.map((shot) => {
                const asset = studio.media.find((item) => item.id === shot.plate)
                const w = (shot.to - shot.from) * pps
                const number = sceneNumber(shots, shot)
                const times = `${clock(shot.from)} to ${clock(shot.to)}`
                return (
                  <div key={shot.id} className="absolute inset-y-1" style={{ left: shot.from * pps, width: Math.max(2, w - 2) }}
                    onDragOver={(event) => { if (event.dataTransfer.types.includes(MEDIA_TYPE) || hasFiles(event)) { event.preventDefault(); setTarget(shot.id) } }}
                    onDragLeave={() => setTarget(null)}
                    onDrop={(event) => dropOnScene(event, shot)}>
                    <button type="button" aria-label={number ? `Scene ${number}, ${times}. Arrow keys move it, with Shift they change its length.` : `Empty, ${times}`}
                      title={number ? 'Drag to move it, drag an end to change how long it shows' : 'No picture here. Drop one in, or pull a neighbour over it.'}
                      className={cn('relative size-full touch-none overflow-clip rounded-md border-2 text-left', number ? 'cursor-grab bg-raised active:cursor-grabbing' : 'border-dashed', scene === shot.id ? 'border-scene' : number ? 'border-transparent hover:border-mute/60' : 'border-line hover:border-mute/60', target === shot.id && 'border-ball')}
                      onPointerDown={(event) => grabStrip(event, shot, 'move')}
                      onDoubleClick={() => { if (asset && scene === shot.id) onCrop(shot.id) }}
                      onKeyDown={(event) => nudgeStrip(event, shot)}>
                      {asset ? <Thumb studio={studio} asset={asset} crop={shot.crop} className="absolute inset-0 size-full opacity-75" /> : null}
                      {w > 46 ? <span className="sticky left-[102px] ml-2 inline-block max-w-[calc(100%-1rem)] truncate rounded bg-ink/75 px-1.5 text-[11px] leading-5 tabular-nums">{target === shot.id ? 'Drop here' : held === shot.id ? times : number || 'Empty'}</span> : null}
                    </button>
                    {asset && scene === shot.id && held !== shot.id && w > 60 ? (
                      <span className="pointer-events-none absolute inset-y-0 right-3 left-3 z-10 flex items-center justify-end">
                        <button type="button" title="Crop this scene" aria-label={`Crop scene ${number}`} className="pointer-events-auto sticky right-2 left-[96px] grid size-7 place-items-center rounded-md bg-ink/85 hover:bg-ink" onClick={() => onCrop(shot.id)}><ViewfinderCircleIcon className="size-4" /></button>
                      </span>
                    ) : null}
                    {number ? (['start', 'end'] as const).map((edge) => (
                      <span key={edge} data-edge={edge} title={edge === 'start' ? 'Drag to change when it starts' : 'Drag to change when it ends'} style={{ width: Math.min(11, Math.max(3, w / 3)) }}
                        className={cn('absolute inset-y-0 z-10 cursor-col-resize touch-none after:absolute after:inset-y-2.5 after:w-[3px] after:rounded after:bg-text/80 hover:after:bg-ball', edge === 'start' ? 'left-0 after:left-1' : 'right-0 after:right-1')}
                        onPointerDown={(event) => grabStrip(event, shot, edge)} />
                    )) : null}
                  </div>
                )
              }) : <p className="px-3 text-[13px] leading-[3.5rem] text-mute">Add a backing track to start the timeline</p>}
            </div>
          </div>

          <div className="flex h-[62px]" {...lyricDrop}>
            <div className={label} style={{ width: LABEL }}>Lyrics</div>
            <div className={cn('relative flex-1', locked && 'opacity-50')}>
              {lyrics.map((line, li) => (seen(line) ? (
                <div key={li}>
                  <button type="button" tabIndex={-1} aria-label={`Slide line ${li + 1}`} onPointerDown={(event) => grabLine(event, li)}
                    className={cn('absolute top-1 h-[22px] cursor-grab touch-none overflow-hidden rounded-t-md px-1.5 text-left text-[11px] leading-[22px] whitespace-nowrap', pick?.li === li ? 'bg-lyric text-ink' : 'bg-lyric/25 text-lyric hover:bg-lyric/40')}
                    style={{ left: lineStart(line) * pps, width: Math.max(3, (lineEnd(line) - lineStart(line)) * pps) }}>
                    {(lineEnd(line) - lineStart(line)) * pps > 30 ? <span className="sticky left-[98px]">{line.text}</span> : null}
                  </button>
                  {line.w.map((word, wi) => {
                    const w = Math.max(2, (word.fe - word.fs) * pps)
                    const chosen = pick?.li === li && pick.wi === wi
                    return (
                      <button key={wi} type="button" tabIndex={chosen ? 0 : -1} aria-label={`${word.w}, ${clock(word.fs, true)}. Arrow keys nudge it.`}
                        onPointerDown={(event) => grabWord(event, li, wi, 'move')}
                        onKeyDown={(event) => nudge(event, li, wi)}
                        className={cn('absolute top-[27px] h-[30px] cursor-grab touch-none overflow-hidden rounded-[5px] border-l text-left text-xs leading-[30px] whitespace-nowrap', chosen ? 'z-10 border-lyric bg-lyric text-ink' : 'border-lyric bg-raised hover:bg-line', needsCheck(line, wi) && !chosen && 'border-l-[3px] border-ball')}
                        style={{ left: word.fs * pps, width: w }}>
                        {w > 14 ? <span className="px-1">{word.w}</span> : null}
                        {w > 16 ? <>
                          <span className="absolute inset-y-0 left-0 w-1.5 cursor-col-resize" onPointerDown={(event) => grabWord(event, li, wi, 'start')} />
                          <span className="absolute inset-y-0 right-0 w-2 cursor-col-resize border-r-2 border-current/40" onPointerDown={(event) => grabWord(event, li, wi, 'end')} />
                        </> : null}
                      </button>
                    )
                  })}
                </div>
              ) : null))}
              {ghost !== null ? <span className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-ball" style={{ left: ghost * pps }} /> : null}
            </div>
          </div>

          <div className="flex h-12 pb-1">
            <div className={label} style={{ width: LABEL }}>{doc.vocalStem ? 'Vocal' : 'Audio'}</div>
            <div className="relative flex-1 cursor-ew-resize touch-none" onPointerDown={scrub}>
              <canvas ref={canvas} className="absolute top-0 h-11" style={{ left: view.left, width: Math.max(1, view.width - LABEL) }} />
            </div>
          </div>

          <div className="pointer-events-none absolute inset-y-0 z-10" style={{ left: LABEL }}>
            <div ref={head} className="absolute inset-y-0 w-px bg-ball"><span title="Drag the playhead" className="pointer-events-auto absolute -top-1 -left-2.5 size-5 cursor-ew-resize touch-none after:absolute after:top-1 after:left-[5px] after:size-[11px] after:rounded-full after:bg-ball" onPointerDown={scrub} /></div>
          </div>
        </div>
      </div>
    </section>
  )
}
