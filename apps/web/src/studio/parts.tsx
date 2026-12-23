import { ChevronDownIcon } from '@heroicons/react/24/outline'
import { useId, useRef, useState, useSyncExternalStore, type DragEvent, type ReactNode } from 'react'
import type { Studio, Role } from './useStudio'
import { cn } from '@/lib/utils'

export const Section = ({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) => (
  <section className="border-b border-line/60 px-4 py-4 last:border-0">
    <div className="mb-3 flex min-h-6 items-center justify-between gap-2">
      <h2 className="text-sm font-semibold">{title}</h2>
      {aside}
    </div>
    {children}
  </section>
)

/* Sections fold to one line that shows the current choice. Normally one is open at a time, so the list stays short.
   After Expand all they are all open, and each can be folded on its own. The browser remembers it. */
type Folds = { all: boolean; open: string; closed: string[] }
const FOLDS = 'studio-folds'
const readFolds = (): Folds => {
  try {
    const saved = JSON.parse(localStorage.getItem(FOLDS) || '{}')
    return { all: saved.all === true, open: typeof saved.open === 'string' ? saved.open : '', closed: Array.isArray(saved.closed) ? saved.closed : [] }
  } catch { return { all: false, open: '', closed: [] } }
}
let folds = readFolds()
const watchers = new Set<() => void>()
const setFolds = (next: Folds) => {
  folds = next
  try { localStorage.setItem(FOLDS, JSON.stringify(next)) } catch { /* Private windows may refuse. It still works until the page closes. */ }
  watchers.forEach((tell) => tell())
}
const useFolds = () => useSyncExternalStore((tell) => { watchers.add(tell); return () => { watchers.delete(tell) } }, () => folds)

export const FoldAll = () => {
  const { all } = useFolds()
  return (
    <div className="flex justify-end border-b border-line/60 px-2 py-1">
      <button type="button" onClick={() => setFolds({ all: !all, open: '', closed: [] })} className="h-7 rounded-md px-2 text-[13px] text-mute hover:bg-raised hover:text-text">{all ? 'Fold all' : 'Expand all'}</button>
    </div>
  )
}

export const Fold = ({ title, now, aside, children }: { title: string; now?: ReactNode; aside?: ReactNode; children: ReactNode }) => {
  const state = useFolds()
  const open = state.all ? !state.closed.includes(title) : state.open === title
  const body = useId()
  const section = useRef<HTMLElement>(null)
  const toggle = () => {
    if (state.all) setFolds({ ...state, closed: open ? [...state.closed, title] : state.closed.filter((item) => item !== title) })
    else setFolds({ ...state, open: open ? '' : title })
    // Folding the one above moves this one, so bring it back into view.
    if (!open) requestAnimationFrame(() => section.current?.scrollIntoView({ block: 'nearest' }))
  }
  return (
    <section ref={section} className="border-b border-line/60 last:border-0">
      <h2>
        <button type="button" aria-expanded={open} aria-controls={open ? body : undefined} onClick={toggle} className="flex h-12 w-full items-center gap-3 px-4 text-left text-sm hover:bg-raised">
          <span className="shrink-0 font-semibold">{title}</span>
          <span className="flex min-w-0 flex-1 items-center justify-end gap-1.5 text-[13px] text-mute"><span className="flex min-w-0 items-center gap-1.5 truncate">{now}</span></span>
          <ChevronDownIcon aria-hidden="true" className={cn('size-4 shrink-0 text-mute transition-transform', open && 'rotate-180')} />
        </button>
      </h2>
      {open ? (
        <div id={body} className="px-4 pt-1 pb-4">
          {aside ? <div className="mb-2 flex justify-end">{aside}</div> : null}
          {children}
        </div>
      ) : null}
    </section>
  )
}

export const Dots = ({ colors }: { colors: string[] }) => <>{colors.map((color, i) => <span key={i} className="size-4 rounded-full border border-line" style={{ background: color }} />)}</>

export const Slider = ({ label, value, min = 0, max = 1, step = 0.01, show, onChange }: {
  label: string; value: number; min?: number; max?: number; step?: number; show?: string; onChange: (value: number) => void
}) => (
  <label className="grid grid-cols-[6.5rem_1fr_3rem] items-center gap-2 text-[13px]">
    <span className="text-mute">{label}</span>
    <input type="range" className="min-w-0" min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} />
    <span className="text-right tabular-nums">{show ?? `${Math.round(value * 100)}%`}</span>
  </label>
)

export const Segments = <T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: readonly { id: T; name: string }[]; onChange: (value: T) => void
}) => (
  <div className="grid grid-cols-[6.5rem_1fr] items-center gap-2 text-[13px]">
    <span className="text-mute">{label}</span>
    <div role="group" aria-label={label} className="flex rounded-lg bg-ink p-0.5">
      {options.map((option) => (
        <button key={option.id} type="button" aria-pressed={value === option.id} onClick={() => onChange(option.id)}
          className={cn('h-7 flex-1 rounded-md px-1 whitespace-nowrap', value === option.id ? 'bg-line text-text' : 'text-mute hover:text-text')}>
          {option.name}
        </button>
      ))}
    </div>
  </div>
)

export const Swatch = ({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) => (
  <label className="flex cursor-pointer flex-col items-center gap-1.5 text-xs text-mute">
    <span className="relative size-10 overflow-hidden rounded-full border-2 border-line focus-within:border-lyric" style={{ background: value }}>
      <input type="color" className="absolute inset-0 size-full cursor-pointer opacity-0" value={value} onChange={(event) => onChange(event.target.value)} />
    </span>
    {label}
  </label>
)

export const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes('Files')

export const DropZone = ({ studio, role, accept, multiple, className, children }: {
  studio: Studio; role: Role; accept: string; multiple?: boolean; className?: string; children: ReactNode
}) => {
  const [over, setOver] = useState(false)
  const busy = studio.uploads.filter((item) => item.role === role)
  return (
    <label
      className={cn('relative block overflow-hidden rounded-xl border border-dashed border-line transition-colors focus-within:border-lyric hover:border-mute', over && 'border-solid border-lyric bg-lyric/10', className)}
      onDragOver={(event) => { if (hasFiles(event)) { event.preventDefault(); setOver(true) } }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault()
        event.stopPropagation()
        setOver(false)
        const files = Array.from(event.dataTransfer.files)
        studio.addFiles(multiple ? files : files.slice(0, 1), role)
      }}
    >
      <input type="file" className="sr-only" accept={accept} multiple={multiple} onChange={(event) => {
        studio.addFiles(Array.from(event.target.files || []), role)
        event.target.value = ''
      }} />
      {children}
      {busy.length ? (
        <span className="absolute inset-0 flex flex-col justify-center gap-2 bg-panel/95 px-4 text-[13px]" role="status">
          <span className="truncate">{busy[0].ratio < 1 ? `Uploading ${busy[0].name}` : `Preparing ${busy[0].name}`}</span>
          <Progress value={busy[0].ratio} />
        </span>
      ) : null}
    </label>
  )
}

export const Progress = ({ value }: { value: number }) => (
  <span className="block h-1.5 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)}>
    <span className="block h-full rounded-full bg-lyric transition-[width]" style={{ width: `${Math.max(3, value * 100)}%` }} />
  </span>
)

/* Shows a running job, and says so when no worker is there to pick it up. */
export const JobStrip = ({ studio, types, labels }: { studio: Studio; types: string[]; labels: Record<string, string> }) => {
  const job = studio.active.find((item) => types.includes(item.type))
  if (!job) return null
  const stuck = job.status === 'queued' && Date.now() - Date.parse(job.createdAt) > 9000
  return (
    <div className="space-y-2 rounded-xl bg-raised p-3 text-[13px]" role="status">
      <div className="flex items-center justify-between gap-2">
        <span>{labels[job.type]}</span>
        <button type="button" className="text-mute hover:text-text" onClick={() => studio.cancelJob(job.id)}>Cancel</button>
      </div>
      <Progress value={job.progress} />
      {stuck ? <p className="text-lyric">Still waiting for the background worker. Start it with <code>npm run dev:worker</code>.</p> : null}
    </div>
  )
}
