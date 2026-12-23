import { backdropPresets, type Backdrop, type ProjectDoc } from '@bsharp/shared'
import { Button } from '@/components/ui/button'
import { Fold, Segments, Slider, Swatch } from './parts'
import type { Studio } from './useStudio'

const css = ({ kind, colors, angle }: Pick<Backdrop, 'kind' | 'colors' | 'angle'>) => (
  kind === 'solid' || colors.length < 2 ? colors[0] : kind === 'radial' ? `radial-gradient(${colors.join(',')})` : `linear-gradient(${angle + 90}deg,${colors.join(',')})`
)

export const BackdropSection = ({ studio }: { studio: Studio }) => {
  const backdrop = (studio.doc as ProjectDoc).backdrop as Backdrop
  const { kind, colors } = backdrop
  const set = (patch: Partial<Backdrop>, key = Object.keys(patch)[0]) => studio.change({ backdrop: { ...backdrop, ...patch } }, `backdrop-${key}`)
  const setColor = (index: number, value: string) => set({ colors: colors.map((color, i) => (i === index ? value : color)) }, `color-${index}`)
  const shown = kind === 'solid' ? colors.slice(0, 1) : colors
  return (
    <Fold title="Background colour" now={<span className="h-4 w-12 rounded border border-line" style={{ background: css(backdrop) }} />}>
      <div className="space-y-3">
        <Segments label="Fill" value={kind} options={[{ id: 'solid', name: 'Solid' }, { id: 'linear', name: 'Gradient' }, { id: 'radial', name: 'Glow' }]}
          onChange={(next) => set({ kind: next, colors: next !== 'solid' && colors.length < 2 ? [...colors, '#c2487e'] : colors })} />
        <div className="flex items-start gap-5 pt-1">
          {shown.map((color, i) => <Swatch key={i} label={kind === 'solid' ? 'Colour' : i === 0 ? 'First' : i === colors.length - 1 ? 'Last' : 'Middle'} value={color} onChange={(value) => setColor(i, value)} />)}
          {kind !== 'solid' ? (
            colors.length < 3
              ? <Button variant="ghost" size="sm" className="mt-1" onClick={() => set({ colors: [colors[0], '#e0694f', colors[1]] })}>Add a colour</Button>
              : <Button variant="ghost" size="sm" className="mt-1" onClick={() => set({ colors: [colors[0], colors[2]] })}>Remove middle</Button>
          ) : null}
        </div>
        {kind === 'linear' ? <Slider label="Direction" max={360} step={5} value={backdrop.angle} show={`${backdrop.angle}°`} onChange={(angle) => set({ angle })} /> : null}
        {kind !== 'solid' ? <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" className="size-4 accent-ball" checked={backdrop.drift} onChange={(event) => set({ drift: event.target.checked })} /> Drift slowly</label> : null}
        {kind !== 'solid' ? (
          <div role="group" aria-label="Ready-made gradients" className="grid grid-cols-4 gap-1.5">
            {backdropPresets.map((preset) => (
              <button key={preset.name} type="button" onClick={() => set({ colors: [...preset.colors] }, `preset-${preset.name}`)} className="overflow-hidden rounded-lg border-2 border-transparent bg-raised hover:border-mute">
                <span className="block h-8" style={{ background: css({ kind, colors: [...preset.colors], angle: backdrop.angle }) }} />
                <span className="block py-1 text-center text-xs">{preset.name}</span>
              </button>
            ))}
          </div>
        ) : null}
        <p className="text-[13px] text-mute">Your pictures stay in the timeline but are hidden in this look.</p>
      </div>
    </Fold>
  )
}
