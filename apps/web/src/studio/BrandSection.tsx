import { useRef } from 'react'
import { titleCard, watermarkCorners, type BarSettings, type ProjectDoc, type Watermark, type WatermarkCorner } from '@bsharp/shared'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { Fold, Segments, Slider } from './parts'
import type { Transport } from './transport'
import type { Studio } from './useStudio'

export const TitleSection = ({ studio, transport }: { studio: Studio; transport: Transport }) => {
  const doc = studio.doc as ProjectDoc
  const card = titleCard(doc)
  // The vinyl look prints the title beside the record for the whole song.
  const vinyl = doc.templateId === 'vinyl'
  return (
    <Fold title="Title card" now={doc.hideTitle && !vinyl ? 'Off' : doc.subtitle || doc.credits || ''} aside={card && !vinyl ? <Button variant="ghost" size="sm" onClick={() => transport.seek(card.from + Math.min(1.2, (card.to - card.from) / 2))}>Show it</Button> : null}>
      {vinyl ? null : <div className="mb-3"><Segments label="Title card" value={doc.hideTitle ? 'hide' : 'show'} options={[{ id: 'show', name: 'Show' }, { id: 'hide', name: 'Hide' }]} onChange={(value) => studio.change({ hideTitle: value === 'hide' })} /></div>}
      <label className="mb-3 grid grid-cols-[6.5rem_1fr] items-center gap-2 text-[13px]">
        <span className="text-mute">Subtitle</span>
        <Input className="h-8" aria-label="Subtitle" maxLength={80} value={doc.subtitle || ''} placeholder="Original key" onChange={(event) => studio.change({ subtitle: event.target.value }, 'subtitle')} />
      </label>
      <label className="grid grid-cols-[6.5rem_1fr] items-center gap-2 text-[13px]">
        <span className="text-mute">Credits</span>
        <Input className="h-8" aria-label="Credits line" maxLength={200} value={doc.credits || ''} placeholder="Words and music by" onChange={(event) => studio.change({ credits: event.target.value }, 'credits')} />
      </label>
      <p className="mt-2 text-[13px] text-mute">{doc.hideTitle && !vinyl ? 'You turned the title card off, so the title, artist and these lines are not in the video.' : 'Shown under the title and artist. Each version has its own subtitle.'}</p>
    </Fold>
  )
}

const spots: Record<Exclude<WatermarkCorner, 'none'>, string> = {
  'top-left': 'left-1.5 top-1.5',
  'top-right': 'right-1.5 top-1.5',
  'bottom-left': 'bottom-1.5 left-1.5',
  'bottom-right': 'bottom-1.5 right-1.5',
}

export const BrandSection = ({ studio }: { studio: Studio }) => {
  const doc = studio.doc as ProjectDoc
  const bar = doc.bar as BarSettings
  const mark = doc.watermark as Watermark
  const latest = useRef(bar)
  latest.current = bar
  const set = (patch: Partial<Watermark>) => studio.change({ watermark: { ...mark, ...patch } }, `watermark-${Object.keys(patch)[0]}`)
  const setLogo = (logo: string) => studio.change({ bar: { ...latest.current, logo } })
  const logo = studio.logos.find((asset) => asset.id === bar.logo)
  const uploading = studio.uploads.some((item) => item.role === 'logo')
  const addLogo = async (file?: File) => {
    if (!file) return
    const [id] = (await studio.addFiles([file], 'logo')) || []
    if (id) setLogo(id)
  }
  const on = mark.corner !== 'none'
  return (
    <Fold title="Brand" now={doc.brand || (logo ? 'Logo' : 'None')}>
      <p className="mb-3 text-[13px] text-mute">Your name and logo, used on the progress bar and the watermark.</p>
      <div className="space-y-3">
        <label className="grid grid-cols-[6.5rem_1fr] items-center gap-2 text-[13px]">
          <span className="text-mute">Name</span>
          <Input className="h-8" aria-label="Brand name" maxLength={40} value={doc.brand} placeholder="Leave empty for none" onChange={(event) => studio.change({ brand: event.target.value, bar }, 'brand')} />
        </label>
        <div className="grid grid-cols-[6.5rem_1fr] items-center gap-2 text-[13px]">
          <span className="text-mute">Logo</span>
          <span className="flex items-center gap-2">
            {logo ? <img src={studio.url(logo.relPath)} alt="Your logo" className="h-8 max-w-20 rounded bg-ink object-contain p-0.5" /> : null}
            <label className="cursor-pointer rounded-lg border border-line px-3 py-1.5 font-semibold focus-within:border-lyric hover:bg-raised">
              {uploading ? 'Uploading' : logo ? 'Replace' : 'Add a logo'}
              <input type="file" className="sr-only" accept="image/png,image/jpeg,image/webp" disabled={uploading} onChange={(event) => { addLogo(event.target.files?.[0]); event.target.value = '' }} />
            </label>
            {logo ? <Button variant="ghost" size="sm" onClick={() => setLogo('')}>Remove</Button> : null}
          </span>
        </div>
        <div className="grid grid-cols-[6.5rem_1fr] items-start gap-2 text-[13px]">
          <span className="pt-1.5 text-mute">Watermark</span>
          <div role="group" aria-label="Watermark" className="grid grid-cols-5 gap-1">
            {watermarkCorners.map((item) => (
              <button key={item.id} type="button" aria-label={item.name} title={item.name} aria-pressed={mark.corner === item.id} onClick={() => set({ corner: item.id })}
                className={cn('relative h-8 rounded-md border-2 bg-ink text-xs', mark.corner === item.id ? 'border-lyric' : 'border-line hover:border-mute')}>
                {item.id === 'none' ? 'Off' : <span className={cn('absolute h-1.5 w-3.5 rounded-sm', spots[item.id], mark.corner === item.id ? 'bg-lyric' : 'bg-mute')} />}
              </button>
            ))}
          </div>
        </div>
        {on && logo && doc.brand ? <Segments label="Show" value={mark.show} options={[{ id: 'both', name: 'Both' }, { id: 'logo', name: 'Logo' }, { id: 'name', name: 'Name' }]} onChange={(show) => set({ show })} /> : null}
        {on ? <Slider label="Mark size" min={0.5} max={2} step={0.05} value={mark.size} onChange={(size) => set({ size })} /> : null}
        {on ? <Slider label="Strength" min={0.1} max={1} step={0.05} value={mark.opacity} onChange={(opacity) => set({ opacity })} /> : null}
        {on && !logo && !doc.brand ? <p className="text-[13px] text-lyric">Add a name or a logo for the watermark to show.</p> : null}
        {mark.corner.startsWith('bottom') ? <p className="text-[13px] text-mute">Long lyric lines can reach the bottom corners. The top corners stay clear of them.</p> : null}
      </div>
    </Fold>
  )
}
