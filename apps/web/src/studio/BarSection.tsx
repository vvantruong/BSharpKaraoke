import '../../../../packages/karaoke-runtime/mascots.js'
import { useEffect, useRef } from 'react'
import { barMascots, lyricFonts, type BarMascotId, type BarSettings, type ProjectDoc } from '@bsharp/shared'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { Fold, Segments, Swatch } from './parts'
import type { Transport } from './transport'
import type { Studio } from './useStudio'

const mascots = (window as unknown as { KaraokeMascots: { draw: (ctx: CanvasRenderingContext2D, id: string, t: number, beat?: number) => void } }).KaraokeMascots

/* The same drawing the film uses, so the thumbnail is the real thing. */
const Mascot = ({ id }: { id: BarMascotId }) => {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    const paint = (t: number) => {
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, 160, 120)
      ctx.setTransform(1.35, 0, 0, 1.35, 80, 112)
      mascots.draw(ctx, id, t, 0.6)
    }
    paint(1)
    if (id === 'none' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let frame = 0
    const loop = (now: number) => { paint(now / 1000); frame = requestAnimationFrame(loop) }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [id])
  return <canvas ref={canvas} width={160} height={120} className="block w-full" aria-hidden="true" />
}

/* Same as in film-runtime.js: a wait this long gets the bar, and the words return 4 seconds before the voice. */
const LONG_BREAK = 7

/* The middle of the longest wait for the voice, which is where the bar is on screen. */
const barMoment = (doc: ProjectDoc) => {
  let end = 0
  let best = { gap: 0, at: 0 }
  for (const line of doc.lyrics.filter((item) => item.w.length).sort((a, b) => a.w[0].fs - b.w[0].fs)) {
    const on = line.w[0].fs
    if (on - end > best.gap) best = { gap: on - end, at: end + 0.95 + (on - end - 4.95) * 0.55 }
    end = Math.max(end, line.w[line.w.length - 1].fe)
  }
  return best.gap >= LONG_BREAK ? best.at : null
}

export const BarSection = ({ studio, transport }: { studio: Studio; transport: Transport }) => {
  const doc = studio.doc as ProjectDoc
  const bar = doc.bar as BarSettings
  const latest = useRef(bar)
  latest.current = bar
  const set = (patch: Partial<BarSettings>) => studio.change({ bar: { ...latest.current, ...patch } }, `bar-${Object.keys(patch)[0]}`)
  const moment = barMoment(doc)
  const custom = bar.fill || bar.badge || bar.text
  return (
    <Fold title="Progress bar" now={barMascots.find((item) => item.id === bar.mascot)?.name} aside={moment !== null ? <Button variant="ghost" size="sm" onClick={() => transport.seek(moment)}>Show it</Button> : null}>
      <p className="mb-3 text-[13px] text-mute">{moment === null ? `It appears in the intro and in breaks of ${LONG_BREAK} seconds or more. This song has none that long yet.` : `It fills up during the intro and any break of ${LONG_BREAK} seconds or more.`}</p>
      <div role="group" aria-label="Who rides the bar" className="grid grid-cols-4 gap-1.5">
        {barMascots.map((item) => (
          <button key={item.id} type="button" aria-pressed={bar.mascot === item.id} onClick={() => set({ mascot: item.id })} className={cn('overflow-hidden rounded-lg border-2 bg-raised', bar.mascot === item.id ? 'border-lyric' : 'border-transparent hover:border-line')}>
            <span className="block bg-ink"><Mascot id={item.id} /></span>
            <span className="block py-1 text-center text-xs">{item.name}</span>
          </button>
        ))}
      </div>
      <div className="mt-4 space-y-3">
        <Segments label="Name and logo" value={bar.hideBrand ? 'hide' : 'show'} options={[{ id: 'show', name: 'Show' }, { id: 'hide', name: 'Hide' }]} onChange={(value) => set({ hideBrand: value === 'hide' })} />
        {bar.hideBrand ? null : <Segments label="Lettering" value={bar.font} options={[{ id: 'mono', name: 'Typewriter' }, { id: 'song', name: lyricFonts.find((font) => font.id === doc.lyricFont)?.name || 'Song font' }]} onChange={(font) => set({ font })} />}
        <div className="grid grid-cols-4 items-center">
          <Swatch label="Bar" value={bar.fill || doc.palette.accent} onChange={(fill) => set({ fill })} />
          {bar.hideBrand ? null : <Swatch label="Badge" value={bar.badge || doc.palette.ink} onChange={(badge) => set({ badge })} />}
          {bar.hideBrand ? null : <Swatch label="Name" value={bar.text || bar.fill || doc.palette.accent} onChange={(text) => set({ text })} />}
          {custom ? <Button variant="ghost" size="sm" onClick={() => studio.change({ bar: { ...bar, fill: '', badge: '', text: '' } })}>Reset</Button> : null}
        </div>
      </div>
    </Fold>
  )
}
