import { useState, type DragEvent } from 'react'
import type { Shot } from '@bsharp/shared'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

type VisualAsset = { id: string; kind: string; relPath: string; originalName: string }

type ImageEditorProps = {
  projectId: string
  duration: number
  shots: Shot[]
  visuals: VisualAsset[]
  onUpload: (files: FileList | File[]) => void
  onChange: (shots: Shot[]) => void
}

export const ImageEditor = ({ projectId, duration, shots, visuals, onUpload, onChange }: ImageEditorProps) => {
  const [selectedShot, setSelectedShot] = useState(shots.find((shot) => shot.kind === 'plate')?.id || '')
  const mediaUrl = (asset: VisualAsset) => `/media/${projectId}/${asset.relPath}`

  const assignPlate = (shotId: string, plate: string) => {
    onChange(shots.map((shot) => (shot.id === shotId ? { ...shot, plate } : shot)))
  }

  const handleDropOnShot = (event: DragEvent<HTMLButtonElement>, shotId: string) => {
    event.preventDefault()
    const plate = event.dataTransfer.getData('text/plain')
    if (plate) assignPlate(shotId, plate)
    setSelectedShot(shotId)
  }

  const handleShotTime = (shotId: string, edge: 'from' | 'to', value: number) => {
    onChange(shots.map((shot) => {
      if (shot.id !== shotId) return shot
      if (edge === 'from') return { ...shot, from: Math.min(value, shot.to - 0.2) }
      return { ...shot, to: Math.max(value, shot.from + 0.2) }
    }))
  }

  return (
    <div className="space-y-6">
      <label className="flex cursor-pointer justify-center rounded-lg border border-dashed border-white/25 px-6 py-8">
        <div className="text-center">
          <p className="text-sm font-semibold text-indigo-400">Drop images or videos here</p>
          <p className="mt-1 text-xs text-gray-400">Then drag a picture onto a shot.</p>
          <input
            className="sr-only"
            type="file"
            accept="image/*,video/*"
            multiple
            onChange={(event) => {
              if (event.target.files) onUpload(event.target.files)
            }}
          />
        </div>
      </label>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {visuals.map((asset) => (
          <button
            key={asset.id}
            type="button"
            draggable
            aria-label={`Drag ${asset.originalName} onto a shot`}
            className="overflow-hidden rounded-lg bg-gray-900 text-left outline -outline-offset-1 outline-white/10"
            onDragStart={(event) => event.dataTransfer.setData('text/plain', asset.id)}
            onClick={() => {
              if (selectedShot) assignPlate(selectedShot, asset.id)
            }}
          >
            {asset.kind === 'clip' ? (
              <video src={mediaUrl(asset)} className="aspect-video w-full object-cover" muted />
            ) : (
              <img src={mediaUrl(asset)} alt={asset.originalName} className="aspect-video w-full object-cover" />
            )}
            <p className="truncate px-2 py-1.5 text-xs text-gray-300">{asset.originalName}</p>
          </button>
        ))}
      </div>
      {!visuals.length ? <p className="text-sm text-gray-400">No pictures yet. Upload stills or clips for the film.</p> : null}

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">Shots</h3>
          <p className="text-xs text-gray-400">{duration ? `${duration.toFixed(1)}s film` : 'Add a song to set the length'}</p>
        </div>
        <div className="flex h-16 overflow-hidden rounded-lg bg-gray-950 outline -outline-offset-1 outline-white/10">
          {shots.map((shot) => {
            const visual = visuals.find((asset) => asset.id === shot.plate)
            const width = duration ? `${Math.max(4, ((shot.to - shot.from) / duration) * 100)}%` : `${100 / Math.max(1, shots.length)}%`
            return (
              <button
                key={shot.id}
                type="button"
                style={{ width }}
                aria-label={`${shot.label} ${shot.from.toFixed(1)} to ${shot.to.toFixed(1)}`}
                className={cn(
                  'relative h-full overflow-hidden border-r border-black/40 text-left',
                  selectedShot === shot.id ? 'outline outline-2 outline-indigo-400' : '',
                )}
                onClick={() => setSelectedShot(shot.id)}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => handleDropOnShot(event, shot.id)}
              >
                {visual && visual.kind !== 'clip' ? <img src={mediaUrl(visual)} alt="" className="absolute inset-0 size-full object-cover opacity-70" /> : null}
                <span className="relative z-10 block truncate px-2 py-1 text-[11px] font-medium text-white">{shot.label}</span>
              </button>
            )
          })}
        </div>
        {shots.map((shot) => (
          <div key={shot.id} className={cn('rounded-lg p-3 outline -outline-offset-1 outline-white/10', selectedShot === shot.id ? 'bg-indigo-500/10' : 'bg-gray-900/40')}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button type="button" className="text-sm font-medium text-white" onClick={() => setSelectedShot(shot.id)}>{shot.label}</button>
              <p className="text-xs text-gray-400">{shot.from.toFixed(1)}s – {shot.to.toFixed(1)}s</p>
            </div>
            {shot.kind === 'plate' ? (
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="text-xs text-gray-400">
                  Start
                  <input className="mt-1 w-full" type="range" min={0} max={duration || 1} step={0.1} value={shot.from} onChange={(event) => handleShotTime(shot.id, 'from', Number(event.target.value))} />
                </label>
                <label className="text-xs text-gray-400">
                  End
                  <input className="mt-1 w-full" type="range" min={0} max={duration || 1} step={0.1} value={shot.to} onChange={(event) => handleShotTime(shot.id, 'to', Number(event.target.value))} />
                </label>
              </div>
            ) : <p className="mt-2 text-sm text-gray-400">Title card over the opening shot.</p>}
          </div>
        ))}
        <Button type="button" variant="outline" onClick={() => onChange(shots)}>Save shots</Button>
      </div>
    </div>
  )
}
