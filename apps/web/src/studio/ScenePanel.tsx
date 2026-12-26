import { FilmIcon, PhotoIcon, ScissorsIcon, TrashIcon, ViewfinderCircleIcon, XMarkIcon } from '@heroicons/react/24/outline'
import { shotMotions, type Crop, type ProjectDoc, type Shot } from '@bsharp/shared'
import type { CSSProperties } from 'react'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/input'
import { clock } from '@/lib/api'
import { cn } from '@/lib/utils'
import { DropZone, Section, Segments, Slider } from './parts'
import { autoScenes, patchScene, removeScene, sceneAt, sceneNumber, splitScene } from './scenes'
import type { Transport } from './transport'
import type { Asset, Studio } from './useStudio'

export const MEDIA_TYPE = 'application/x-karaoke-media'

export const Thumb = ({ studio, asset, className, crop }: { studio: Studio; asset?: Asset; className?: string; crop?: Crop }) => {
  const style = crop && { objectViewBox: `inset(${[crop[1], 1 - crop[0] - crop[2], 1 - crop[1] - crop[3], crop[0]].map((side) => `${Math.max(0, side * 100)}%`).join(' ')})` } as CSSProperties
  if (!asset) return <span className={cn('grid place-items-center bg-ink text-mute', className)}><PhotoIcon className="size-5" /></span>
  return asset.kind === 'clip'
    ? <video src={`${studio.url(asset.relPath)}#t=0.5`} muted playsInline preload="metadata" style={style} className={cn('pointer-events-none object-cover', className)} />
    : <img src={studio.url(asset.relPath)} alt="" draggable={false} loading="lazy" style={style} className={cn('object-cover', className)} />
}

type Props = { studio: Studio; transport: Transport; selected: string | null; onSelect: (id: string | null) => void; onCrop: (id: string) => void }

const SceneInspector = ({ studio, transport, shot, onSelect, onCrop }: { studio: Studio; transport: Transport; shot: Shot; onSelect: (id: string | null) => void; onCrop: (id: string) => void }) => {
  const doc = studio.doc as ProjectDoc
  const asset = studio.media.find((item) => item.id === shot.plate)
  const set = (patch: Partial<Shot>) => studio.change({ shots: patchScene(doc.shots, shot.id, patch) }, `scene-${shot.id}-${Object.keys(patch)[0]}`)
  const [x, y] = shot.focus || [0.5, 0.5]
  const split = () => {
    const result = splitScene(doc.shots, transport.time, doc.duration)
    if (!result) { studio.say('Move the playhead to where the cut should be', true); return }
    studio.change({ shots: result.shots })
    onSelect(result.id)
  }
  return (
    <Section title={`${shot.plate ? `Scene ${sceneNumber(doc.shots, shot)}` : 'Empty'}, ${clock(shot.from)} to ${clock(shot.to)}`} aside={<Button variant="ghost" size="icon" className="size-8" aria-label="Close scene" onClick={() => onSelect(null)}><XMarkIcon className="size-5" /></Button>}>
      <div className="space-y-3">
        {asset ? (
          <button type="button" className="relative block aspect-video w-full cursor-crosshair overflow-hidden rounded-lg" aria-label="Choose the part of the picture to keep in frame"
            onClick={(event) => {
              const box = event.currentTarget.getBoundingClientRect()
              if (!event.detail) return
              set({ focus: [Number(((event.clientX - box.left) / box.width).toFixed(2)), Number(((event.clientY - box.top) / box.height).toFixed(2))] })
            }}>
            <Thumb studio={studio} asset={asset} crop={shot.crop} className="size-full" />
            <span className="pointer-events-none absolute size-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_2px_#0008]" style={{ left: `${x * 100}%`, top: `${y * 100}%` }} />
          </button>
        ) : <p className="rounded-lg bg-raised p-4 text-[13px] text-mute">No picture yet. Pick one below and it lands in this scene.</p>}
        {asset ? (
          <div className="flex items-center gap-3">
            <p className="flex-1 text-[13px] text-mute">Click the picture to choose what stays in frame.</p>
            <Button variant="outline" size="sm" onClick={() => onCrop(shot.id)}><ViewfinderCircleIcon className="size-4" /> {shot.crop ? 'Change crop' : 'Crop'}</Button>
          </div>
        ) : null}
        {doc.templateId === 'plain' && doc.filmSource !== 'ai' ? <p className="text-[13px] text-mute">The Plain look holds pictures still.</p> : <label className="grid grid-cols-[6.5rem_1fr] items-center gap-2 text-[13px]">
          <span className="text-mute">Movement</span>
          <Select value={shot.motion || 'zoom-in'} onChange={(event) => set({ motion: event.target.value as Shot['motion'] })}>
            {shotMotions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </Select>
        </label>}
        <Segments label="Comes in with" value={shot.trans} options={[{ id: 'cut', name: 'Cut' }, { id: 'dissolve', name: 'Dissolve' }, { id: 'fade', name: 'Black' }]} onChange={(trans) => set({ trans })} />
        <Segments label="Shape" value={shot.fit || 'cover'} options={[{ id: 'cover', name: 'Fill' }, { id: 'contain', name: 'Whole picture' }]} onChange={(fit) => set({ fit })} />
        {shot.trans !== 'cut' ? <Slider label="Length" min={0.2} max={3} step={0.1} value={shot.fade} show={`${shot.fade.toFixed(1)}s`} onChange={(fade) => set({ fade })} /> : null}
        <Slider label="Darken" max={0.9} value={shot.dim || 0} onChange={(dim) => set({ dim })} />
        <Slider label="Blur" value={shot.blur || 0} onChange={(blur) => set({ blur })} />
        {asset?.kind === 'clip' && asset.durationMs ? <Slider label="Start clip at" max={Math.max(0.1, asset.durationMs / 1000 - 0.5)} step={0.1} value={shot.clipStart || 0} show={clock(shot.clipStart || 0, true)} onChange={(clipStart) => set({ clipStart })} /> : null}
        <div className="flex gap-5 text-[13px]">
          <label className="flex items-center gap-2"><input type="checkbox" className="size-4 accent-ball" checked={Boolean(shot.mono)} onChange={(event) => set({ mono: event.target.checked })} /> Black and white</label>
        </div>
        <div className="flex gap-2 pt-1">
          <Button variant="outline" size="sm" className="flex-1" onClick={split}><ScissorsIcon className="size-4" /> Split at playhead</Button>
          <Button variant="danger" size="sm" disabled={doc.shots.length < 2} onClick={() => { studio.change({ shots: removeScene(doc.shots, shot.id, doc.duration) }); onSelect(null) }}><TrashIcon className="size-4" /> Delete</Button>
        </div>
      </div>
    </Section>
  )
}

export const ScenePanel = ({ studio, transport, selected, onSelect, onCrop }: Props) => {
  const doc = studio.doc as ProjectDoc
  const shot = doc.shots.find((item) => item.id === selected)
  const use = (asset: Asset) => {
    const target = shot || doc.shots[sceneAt(doc.shots, transport.time)]
    if (!target) return
    studio.change({ shots: patchScene(doc.shots, target.id, { plate: asset.id, clipStart: 0, ...(target.plate === asset.id ? {} : { crop: undefined }) }) })
    onSelect(target.id)
  }
  const auto = () => {
    const shots = autoScenes(studio.media.map((asset) => asset.id), doc.lyrics, doc.duration)
    if (shots.length) studio.change({ shots })
    onSelect(null)
  }
  return (
    <>
      {shot ? <SceneInspector studio={studio} transport={transport} shot={shot} onSelect={onSelect} onCrop={onCrop} /> : null}
      <Section title="Pictures and videos" aside={studio.media.length > 1 && doc.duration ? <Button variant="ghost" size="sm" onClick={auto}>Arrange for me</Button> : null}>
        <DropZone studio={studio} role="media" accept="image/*,video/*" multiple>
          <span className="flex items-center gap-3 p-4">
            <PhotoIcon className="size-6 shrink-0 text-scene" />
            <span>
              <span className="block text-sm font-semibold">Add backgrounds</span>
              <span className="block text-[13px] text-mute">Drop any number of images or videos</span>
            </span>
          </span>
        </DropZone>
        {studio.media.length ? (
          <>
            <ul className="mt-3 grid grid-cols-2 gap-2">
              {studio.media.map((asset) => {
                const uses = doc.shots.filter((item) => item.plate === asset.id).length
                return (
                  <li key={asset.id} className="group relative">
                    <button type="button" draggable aria-label={`Use ${asset.originalName}`} title={asset.originalName}
                      className={cn('block w-full cursor-grab overflow-hidden rounded-lg text-left outline-2 outline-transparent hover:outline-mute', shot?.plate === asset.id && 'outline-scene')}
                      onDragStart={(event) => { event.dataTransfer.setData(MEDIA_TYPE, asset.id); event.dataTransfer.effectAllowed = 'copy' }}
                      onClick={() => use(asset)}>
                      <Thumb studio={studio} asset={asset} className="aspect-video w-full" />
                      <span className="flex items-center gap-1 bg-raised px-2 py-1 text-xs text-mute">
                        {asset.kind === 'clip' ? <FilmIcon className="size-3.5 shrink-0" /> : null}
                        <span className="truncate">{asset.originalName}</span>
                        {uses ? <span className="ml-auto text-scene tabular-nums">×{uses}</span> : null}
                      </span>
                    </button>
                    <button type="button" aria-label={`Delete ${asset.originalName}`} className="absolute top-1 right-1 grid size-7 place-items-center rounded-md bg-ink/80 text-text opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
                      onClick={() => { if (!uses || window.confirm(`${asset.originalName} is used in ${uses} ${uses === 1 ? 'scene' : 'scenes'}. Delete it anyway?`)) studio.removeAsset(asset.id) }}>
                      <TrashIcon className="size-4" />
                    </button>
                  </li>
                )
              })}
            </ul>
            <p className="mt-3 text-[13px] text-mute">Drag a picture onto a scene in the timeline, or click it to use it {shot ? 'in this scene' : 'at the playhead'}.</p>
          </>
        ) : null}
      </Section>
    </>
  )
}
