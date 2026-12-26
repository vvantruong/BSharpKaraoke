import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from '@headlessui/react'
import { useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { MIN_CROP, type Crop, type ProjectDoc, type Shot } from '@bsharp/shared'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { Segments } from './parts'
import { patchScene } from './scenes'
import type { Asset, Studio } from './useStudio'

const WIDE = 16 / 9
const grips = [
  { id: 'nw', at: 'left-0 top-0 cursor-nwse-resize' }, { id: 'ne', at: 'left-full top-0 cursor-nesw-resize' },
  { id: 'sw', at: 'left-0 top-full cursor-nesw-resize' }, { id: 'se', at: 'left-full top-full cursor-nwse-resize' },
  { id: 'n', at: 'left-1/2 top-0 cursor-ns-resize' }, { id: 's', at: 'left-1/2 top-full cursor-ns-resize' },
  { id: 'w', at: 'left-0 top-1/2 cursor-ew-resize' }, { id: 'e', at: 'left-full top-1/2 cursor-ew-resize' },
]
const between = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value))

/* `shape` is how many heights of the picture one width of the box must be, or 0 for any shape. */
const widest = ([x, y, w, h]: Crop, shape: number): Crop => {
  const width = Math.min(w, h * shape)
  const height = width / shape
  return [x + (w - width) / 2, y + (h - height) / 2, width, height]
}

const resize = ([x, y, w, h]: Crop, grip: string, dx: number, dy: number, shape: number): Crop => {
  const west = grip.includes('w')
  const north = grip.includes('n')
  const right = x + w
  const bottom = y + h
  const roomX = west ? right : 1 - x
  const roomY = north ? bottom : 1 - y
  let width = west ? w - dx : grip.includes('e') ? w + dx : w
  let height = north ? h - dy : grip.includes('s') ? h + dy : h
  if (shape) {
    width = between(Math.max(width, height * shape), Math.max(MIN_CROP, MIN_CROP * shape), Math.min(roomX, roomY * shape))
    height = width / shape
  } else {
    width = between(width, MIN_CROP, roomX)
    height = between(height, MIN_CROP, roomY)
  }
  return [west ? right - width : x, north ? bottom - height : y, width, height]
}

const CropBox = ({ studio, shot, asset, onClose }: { studio: Studio; shot: Shot; asset: Asset; onClose: () => void }) => {
  const frame = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState<Crop>(shot.crop || [0, 0, 1, 1])
  const [ratio, setRatio] = useState(0)
  const [lock, setLock] = useState<'wide' | 'free'>('wide')
  const shape = lock === 'wide' && ratio ? WIDE / ratio : 0
  const ready = (width: number, height: number) => {
    if (!width || !height || ratio) return
    setRatio(width / height)
    const [, , w, h] = shot.crop || [0, 0, 1, 1]
    if (!shot.crop) setBox(widest([0, 0, 1, 1], (WIDE * height) / width))
    else if (Math.abs((w * width) / (h * height) - WIDE) > 0.03) setLock('free')
  }
  const drag = (event: ReactPointerEvent, grip: string) => {
    event.preventDefault()
    event.stopPropagation()
    const area = frame.current?.getBoundingClientRect()
    if (event.button || !area) return
    const from = box
    const start = [event.clientX, event.clientY]
    const move = (next: PointerEvent) => {
      const dx = (next.clientX - start[0]) / area.width
      const dy = (next.clientY - start[1]) / area.height
      setBox(grip ? resize(from, grip, dx, dy, shape) : [between(from[0] + dx, 0, 1 - from[2]), between(from[1] + dy, 0, 1 - from[3]), from[2], from[3]])
    }
    const stop = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
  }
  const nudge = (event: KeyboardEvent) => {
    const by = { ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, -0.01], ArrowDown: [0, 0.01] }[event.key]
    if (!by) return
    event.preventDefault()
    setBox(([x, y, w, h]) => (event.shiftKey ? resize([x, y, w, h], shape ? 'se' : by[0] ? 'e' : 's', by[0], by[1], shape) : [between(x + by[0], 0, 1 - w), between(y + by[1], 0, 1 - h), w, h]))
  }
  const save = (crop?: Crop) => {
    const doc = studio.doc as ProjectDoc
    const whole = !crop || (crop[2] > 0.995 && crop[3] > 0.995)
    const round = (value: number) => Math.round(value * 10000) / 10000
    // The part to keep in frame was picked on the old crop, so it starts from the middle again.
    studio.change({ shots: patchScene(doc.shots, shot.id, { crop: whole ? undefined : crop.map(round) as Crop, focus: [0.5, 0.5] }) })
    onClose()
  }
  const media = 'pointer-events-none block max-h-[60vh] max-w-full select-none'
  const place = { left: `${box[0] * 100}%`, top: `${box[1] * 100}%`, width: `${box[2] * 100}%`, height: `${box[3] * 100}%` }
  return (
    <DialogPanel className="w-full max-w-3xl rounded-2xl bg-panel p-6 shadow-2xl">
      <DialogTitle className="text-lg font-semibold">Crop {asset.kind === 'clip' ? 'video' : 'picture'}</DialogTitle>
      <p className="mt-1 text-sm text-mute">Drag the box to move it, or its handles to change its size. Only this scene changes.</p>
      <div className="mt-4 grid place-items-center">
        <div ref={frame} className="relative touch-none">
          {asset.kind === 'clip'
            ? <video src={`${studio.url(asset.relPath)}#t=${Math.max(0.1, shot.clipStart || 0.5)}`} muted playsInline preload="auto" className={media} onLoadedMetadata={(event) => ready(event.currentTarget.videoWidth, event.currentTarget.videoHeight)} />
            : <img src={studio.url(asset.relPath)} alt="" draggable={false} className={media} onLoad={(event) => ready(event.currentTarget.naturalWidth, event.currentTarget.naturalHeight)} />}
          {ratio ? <div className="pointer-events-none absolute inset-0 overflow-hidden"><div className="absolute shadow-[0_0_0_9999px_rgba(0,0,0,0.6)]" style={place} /></div> : null}
          {ratio ? (
            <div role="group" tabIndex={0} aria-label="Crop box. Arrow keys move it, with Shift they change its size." onPointerDown={(event) => drag(event, '')} onKeyDown={nudge}
              className="absolute cursor-move outline-2 -outline-offset-2 outline-white focus-visible:outline-lyric" style={place}>
              {grips.filter((grip) => !shape || grip.id.length === 2).map((grip) => (
                <span key={grip.id} data-grip={grip.id} className={cn('absolute grid size-8 -translate-1/2 place-items-center after:size-3.5 after:rounded-full after:border-2 after:border-ink after:bg-white', grip.at)} onPointerDown={(event) => drag(event, grip.id)} />
              ))}
            </div>
          ) : null}
        </div>
      </div>
      <div className="mt-4 max-w-sm"><Segments label="Shape" value={lock} options={[{ id: 'wide', name: 'Widescreen' }, { id: 'free', name: 'Free' }]} onChange={(next) => { setLock(next); if (next === 'wide' && ratio) setBox(widest(box, WIDE / ratio)) }} /></div>
      {shot.motion !== 'still' ? <p className="mt-3 text-[13px] text-mute">This scene also moves slowly within the crop. For exactly this frame, set Movement to Still.</p> : null}
      <div className="mt-5 flex gap-2">
        {shot.crop ? <Button variant="ghost" onClick={() => save()}>Remove crop</Button> : null}
        <Button variant="outline" className="ml-auto" onClick={onClose}>Cancel</Button>
        <Button disabled={!ratio} onClick={() => save(box)}>Crop</Button>
      </div>
    </DialogPanel>
  )
}

export const CropDialog = ({ studio, sceneId, onClose }: { studio: Studio; sceneId: string | null; onClose: () => void }) => {
  const shot = studio.doc?.shots.find((item) => item.id === sceneId)
  const asset = studio.media.find((item) => item.id === shot?.plate)
  return (
    <Dialog open={Boolean(shot && asset)} onClose={onClose} className="relative z-50">
      <DialogBackdrop className="fixed inset-0 bg-black/65" />
      <div className="fixed inset-0 grid place-items-center overflow-y-auto p-4">
        {shot && asset ? <CropBox key={shot.id} studio={studio} shot={shot} asset={asset} onClose={onClose} /> : null}
      </div>
    </Dialog>
  )
}
