import { SparklesIcon } from '@heroicons/react/24/outline'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { canPlaceLyrics, equalizers, leadIns, lyricDusts, lyricFonts, lyricPositions, lyricStyles, templates, type EqualizerId, type EqualizerSettings, type LyricDustId, type LyricStyleId, type ProjectDoc, type TemplateId } from '@bsharp/shared'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/input'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { Dots, Fold, FoldAll, JobStrip, Section, Segments, Slider, Swatch } from './parts'
import { BackdropSection } from './BackdropSection'
import { BarSection } from './BarSection'
import { BrandSection, TitleSection } from './BrandSection'
import { StyleTemplates } from './StyleTemplates'
import type { Transport } from './transport'
import type { Studio } from './useStudio'

type Palette = ProjectDoc['palette']

const Hills = ({ p }: { p: Palette }) => <><circle cx="116" cy="26" r="11" fill={p.light} opacity=".85" /><path d="M0 66 38 34l24 20 30-30 68 46v20H0Z" fill={p.accent} opacity=".75" /><path d="M0 76 60 56l100 26v8H0Z" fill={p.ink} opacity=".7" /></>

const Branch = ({ p }: { p: Palette }) => <><path d="M160 4Q120 16 78 12M126 13Q112 28 98 34" fill="none" stroke={p.ink} strokeWidth="3" strokeLinecap="round" />{[[80, 12, 7], [98, 32, 7], [112, 15, 8], [134, 10, 9], [148, 20, 7]].map(([x, y, r]) => <g key={x} fill="#ffe3ec">{[0, 1, 2, 3, 4].map((i) => <circle key={i} cx={x + Math.sin(i * 1.257) * r * 0.55} cy={y - Math.cos(i * 1.257) * r * 0.55} r={r * 0.45} />)}<circle cx={x} cy={y} r={r * 0.2} fill={p.ball} /></g>)}</>
const Petals = () => <>{[[22, 24], [44, 50], [70, 38], [96, 64], [124, 48], [30, 74], [142, 72]].map(([x, y]) => <ellipse key={x} cx={x} cy={y} rx="4.6" ry="2.6" transform={`rotate(${x * 3} ${x} ${y})`} fill="#ffc9da" />)}</>

const lookArt: Record<TemplateId, (p: Palette) => ReactNode> = {
  cinematic: (p) => <><rect width="160" height="90" fill="#6b5a48" /><Hills p={p} /></>,
  plain: () => <><rect width="160" height="90" fill="#9cc3dc" /><circle cx="116" cy="26" r="11" fill="#fff6d8" /><path d="M0 66 38 34l24 20 30-30 68 46v20H0Z" fill="#5f8f78" /><path d="M0 76 60 56l100 26v8H0Z" fill="#36604f" /></>,
  album: (p) => <><rect width="160" height="90" fill={p.accent} /><g transform="rotate(-5 80 45)"><rect x="34" y="10" width="92" height="66" fill="#fbf7ee" /><svg x="39" y="15" width="82" height="48" viewBox="0 0 160 90" preserveAspectRatio="xMidYMid slice"><rect width="160" height="90" fill="#8fa2a0" /><Hills p={p} /></svg></g></>,
  neon: (p) => <><rect width="160" height="90" fill={p.ink} /><circle cx="80" cy="50" r="24" fill={p.accent} /><rect y="54" width="160" height="36" fill={p.ink} /><path d="M0 54H160M0 62H160M0 74H160M80 54V90M60 54 22 90M100 54l38 36M40 54-30 90M120 54l70 36" stroke={p.ball} strokeWidth="1.2" /></>,
  sunset: (p) => <><rect width="160" height="90" fill={p.ink} /><circle cx="80" cy="36" r="28" fill={p.ball} /><path d="M52 36a28 28 0 0 0 56 0Z" fill={p.accent} /><path d="M50 34H110M50 41H110M50 48H110" stroke={p.ink} strokeWidth="2.4" /><path d="M0 34 18 22 34 44 46 38 60 54H0ZM160 34 142 22 126 44 114 38 100 54H160Z" fill={p.ink} stroke={p.accent} strokeWidth="1.2" /><rect y="54" width="160" height="36" fill={p.ink} /><path d="M0 54H160M0 60H160M0 70H160M0 84H160M80 54V90M62 54 34 90M98 54l28 36M44 54-14 90M116 54l58 36" stroke={p.accent} strokeWidth="1.2" /></>,
  tunnel: (p) => <><rect width="160" height="90" fill={p.ink} /><path d="M0 0 160 90M160 0 0 90M53 0 107 90M107 0 53 90M0 30 160 60M0 60 160 30" stroke={p.ball} strokeWidth=".8" opacity=".6" />{[5, 10, 18, 30, 46, 68].map((r, i) => <rect key={r} x={80 - r} y={45 - r * 0.56} width={r * 2} height={r * 1.12} fill={i ? 'none' : p.accent} stroke={i % 3 ? p.accent : p.ball} strokeWidth={0.8 + i * 0.45} transform={`rotate(${12 - i * 2} 80 45)`} />)}</>,
  highway: (p) => <><rect width="160" height="90" fill={p.ink} /><circle cx="80" cy="40" r="20" fill={p.accent} opacity=".3" /><path d="M80 40-20 90M80 40 180 90" stroke={p.accent} strokeWidth="1.6" /><path d="M80 48v4M80 58v7M80 73v13" stroke={p.light} strokeWidth="2" /><path d="M76 41 12 78M72 44 40 82M70 42 0 62" stroke={p.accent} strokeWidth="2.6" strokeLinecap="round" /><path d="M84 41 148 78M88 44 120 82M90 42 160 62" stroke={p.ball} strokeWidth="2.6" strokeLinecap="round" /><path d="M8 80V6H26M152 80V6H134M46 58V22H54M114 58V22H106" fill="none" stroke={p.ball} opacity=".7" /></>,
  waves: (p) => <><rect width="160" height="90" fill={p.ink} />{[0, 1, 2, 3, 4, 5, 6].map((i) => <path key={i} d={`M0 ${18 + i * 9}Q20 ${8 + i * 9} 40 ${18 + i * 9}T80 ${14 + i * 9} 120 ${20 + i * 9} 160 ${16 + i * 9}`} fill="none" stroke={i < 4 ? p.accent : p.ball} strokeWidth="1.5" opacity={i % 3 ? 0.55 : 1} />)}</>,
  vinyl: (p) => <><rect width="160" height="90" fill={p.ink} /><circle cx="54" cy="45" r="34" fill="#0a0909" /><circle cx="54" cy="45" r="27" fill="none" stroke="#fff" opacity=".15" /><circle cx="54" cy="45" r="13" fill={p.accent} /><circle cx="54" cy="45" r="2" fill={p.ink} /><rect x="100" y="34" width="44" height="7" rx="2" fill={p.light} /><rect x="100" y="47" width="26" height="4" rx="2" fill={p.accent} /></>,
  concert: (p) => <><rect width="160" height="90" fill={p.ink} /><rect x="42" y="12" width="76" height="42" fill={p.accent} opacity=".5" /><path d="M20 0 60 80H36ZM140 0 100 80h24Z" fill={p.ball} opacity=".4" /><path d="M80 0 70 80h20Z" fill={p.light} opacity=".3" /><path d="M0 90V78q8-9 16 0t16 0 16 0 16 0 16 0 16 0 16 0 16 0 16 0 16 0V90Z" /></>,
  vhs: (p) => <><rect width="160" height="90" fill="#3d4a52" /><Hills p={p} /><path d={Array.from({ length: 22 }, (_, i) => `M0 ${i * 4 + 2}H160`).join('')} stroke="#000" strokeWidth="1.4" opacity=".4" /><path d="m12 10 9 5-9 5Z" fill={p.light} /><rect x="112" y="12" width="36" height="6" fill={p.light} /></>,
  blank: () => <><defs><linearGradient id="blank" x2="0" y2="1"><stop stopColor="#2b1b5e" /><stop offset="1" stopColor="#c2487e" /></linearGradient></defs><rect width="160" height="90" fill="url(#blank)" /></>,
  blossom: (p) => <><rect width="160" height="90" fill={p.accent} /><rect width="160" height="90" fill={p.ink} opacity=".45" /><Branch p={p} /><Petals /></>,
  showers: (p) => <><rect width="160" height="90" fill={p.accent} /><rect width="160" height="90" fill={p.ink} opacity=".68" /><Branch p={p} /><Petals /><path d={Array.from({ length: 16 }, (_, i) => `M${(i * 47) % 160} ${(i * 29) % 78}l1.6 13`).join('')} stroke={p.light} opacity=".55" /><ellipse cx="50" cy="83" rx="13" ry="3" fill="none" stroke={p.light} opacity=".5" /><ellipse cx="116" cy="80" rx="9" ry="2" fill="none" stroke={p.light} opacity=".5" /></>,
  moonlit: (p) => <><rect width="160" height="90" fill={p.ink} /><path d="M0 74Q50 62 90 72T160 66V90H0Z" fill={p.accent} opacity=".2" /><circle cx="38" cy="28" r="22" fill={p.light} opacity=".16" /><circle cx="38" cy="28" r="13" fill={p.light} /><Branch p={p} /><Petals /></>,
  autumn: (p) => <><rect width="160" height="90" fill={p.accent} /><circle cx="50" cy="42" r="26" fill={p.light} opacity=".45" /><path d="M0 66Q46 50 86 62T160 54V90H0Z" fill={p.ball} opacity=".7" /><path d="M0 80Q60 68 160 76V90H0Z" fill={p.ink} opacity=".7" />{([[24, 20, 9], [58, 48, 12], [96, 18, 11], [124, 58, 13], [82, 74, 8], [146, 24, 8], [20, 66, 10]]).map(([x, y, r], i) => <path key={x} d="M0-1 .15-.66 .36-.76 .27-.32 .58-.54 .65-.37 .98-.31 .79-.1 .9 .06 .45 .28 .5 .45 .06 .38 .1 .95-.06 .38-.5 .45-.45 .28-.9 .06-.79-.1-.98-.31-.65-.37-.58-.54-.27-.32-.36-.76-.15-.66Z" transform={`translate(${x} ${y}) rotate(${x * 5}) scale(${r})`} fill={i % 2 ? '#ffd56b' : p.ball} />)}</>,
  lantern: (p) => <><rect width="160" height="90" fill={p.ink} /><circle cx="130" cy="20" r="8" fill={p.light} /><path d="M0 76Q40 60 80 72T160 66V90H0Z" fill={p.accent} opacity=".22" />{[[34, 40, 1.5], [72, 24, 0.9], [92, 54, 1.2], [122, 48, 0.7], [54, 68, 0.8], [14, 18, 0.6]].map(([x, y, s]) => <g key={x} transform={`translate(${x} ${y}) scale(${s})`}><circle r="17" fill={p.accent} opacity=".2" /><path d="M-4.5 8C-6 2-9-10 0-10S6 2 4.5 8Z" fill={p.ball} /><path d="M-4.5 8C-5 4-6 0-6-2H6C6 0 5 4 4.5 8Z" fill={p.accent} /></g>)}</>,
  rain: (p) => <><rect width="160" height="90" fill="#33505f" /><g opacity=".45"><Hills p={p} /></g>{[[20, 22, 4], [38, 58, 6], [58, 30, 3], [76, 66, 4], [94, 18, 5], [112, 52, 7], [134, 30, 4], [146, 70, 5], [66, 12, 2.5], [12, 72, 3]].map(([x, y, r]) => <g key={x}>{r > 4.5 ? <path d={`M${x} ${y}V${y - 34}`} stroke={p.light} strokeWidth={r * 0.7} opacity=".2" /> : null}<ellipse cx={x} cy={y} rx={r} ry={r * 1.25} fill={p.accent} opacity=".75" /><circle cx={x - r * 0.3} cy={y - r * 0.5} r={r * 0.24} fill="#fff" /></g>)}</>,
  lights: (p) => <><rect width="160" height="90" fill={p.ink} />{[[22, 30, 16], [50, 58, 20], [78, 26, 12], [104, 56, 17], [132, 30, 21], [146, 70, 11], [16, 72, 10], [90, 74, 9]].map(([x, y, r], i) => <circle key={x} cx={x} cy={y} r={r} fill={i % 2 ? p.ball : p.accent} stroke={i % 2 ? p.ball : p.accent} fillOpacity=".4" strokeOpacity=".7" />)}</>,
  aurora: (p) => <><defs><linearGradient id="aurora-a" x2="0" y2="1"><stop stopColor={p.accent} stopOpacity="0" /><stop offset="1" stopColor={p.accent} /></linearGradient><linearGradient id="aurora-b" x2="0" y2="1"><stop stopColor={p.ball} stopOpacity="0" /><stop offset="1" stopColor={p.ball} /></linearGradient></defs><rect width="160" height="90" fill={p.ink} /><path d="M0 8Q40-8 80 8T160 2V40Q120 54 80 38T0 46Z" fill="url(#aurora-b)" opacity=".7" /><path d="M0 22Q40 34 80 18T160 24V56Q120 44 80 58T0 52Z" fill="url(#aurora-a)" opacity=".8" /><path d="M0 74 34 58l26 14 34-20 30 18 36-12v32H0Z" fill="#030912" /></>,
  space: (p) => <><rect width="160" height="90" fill={p.ink} />{Array.from({ length: 46 }, (_, i) => <circle key={i} cx={((i * 0.7549) % 1) * 160} cy={((i * 0.5698) % 1) * 90} r={0.5 + (i % 4) * 0.25} fill={p.light} opacity={0.5 + (i % 3) * 0.25} />)}</>,
  film: (p) => <><rect width="160" height="90" fill="#8d7150" /><Hills p={p} /><path d="M46 0V90M118 0V90" stroke={p.light} opacity=".5" /><path d="m24 20 5 3M92 66l-4 5M134 50l5-2M66 34l2 4" stroke={p.ink} strokeWidth="1.6" strokeLinecap="round" /><path fillRule="evenodd" d="M0 0H160V90H0ZM12 5Q5 5 5 12V78Q5 85 12 85H148Q155 85 155 78V12Q155 5 148 5Z" fill="#0a0602" /></>,
  minimal: (p) => <><defs><radialGradient id="soft"><stop stopColor={p.accent} stopOpacity=".8" /><stop offset="1" stopColor={p.accent} stopOpacity="0" /></radialGradient></defs><rect width="160" height="90" fill={p.ink} /><ellipse cx="50" cy="36" rx="70" ry="50" fill="url(#soft)" /><rect x="40" y="40" width="80" height="9" rx="3" fill={p.light} /></>,
}

const styleArt: Record<LyricStyleId, ReactNode> = {
  'bounce-ball': <><path d="M22 12Q38-4 54 12" fill="none" stroke="currentColor" strokeDasharray="2 3" opacity=".6" /><circle cx="54" cy="12" r="5" className="fill-ball" /><rect x="8" y="22" width="26" height="7" rx="2" className="fill-lyric" /><rect x="40" y="22" width="30" height="7" rx="2" className="fill-text" /></>,
  'fill-sweep': <><rect x="8" y="10" width="64" height="7" rx="2" className="fill-text" /><rect x="8" y="10" width="38" height="7" rx="2" className="fill-lyric" /><rect x="16" y="23" width="48" height="7" rx="2" className="fill-text" opacity=".6" /></>,
  'dual-line': <><rect x="5" y="8" width="54" height="9" rx="2" className="fill-text" /><rect x="5" y="8" width="30" height="9" rx="2" className="fill-lyric" /><rect x="21" y="22" width="54" height="9" rx="2" className="fill-text" opacity=".5" /></>,
  'word-pop': <><rect x="8" y="6" width="18" height="10" rx="2" className="fill-lyric" /><rect x="29" y="3" width="24" height="15" rx="3" className="fill-lyric" /><rect x="56" y="6" width="16" height="10" rx="2" className="fill-text" /><rect x="14" y="23" width="52" height="10" rx="2" className="fill-text" opacity=".45" /></>,
  scroll: <><rect x="16" y="4" width="48" height="5" rx="2" className="fill-lyric" opacity=".45" /><rect x="10" y="12.5" width="60" height="5" rx="2" className="fill-text" /><rect x="10" y="12.5" width="34" height="5" rx="2" className="fill-lyric" /><rect x="18" y="21" width="44" height="5" rx="2" className="fill-text" opacity=".45" /><rect x="12" y="29.5" width="56" height="5" rx="2" className="fill-text" opacity=".45" /></>,
}

const heart = 'M0 5C-9-1-4-7 0-2 4-7 9-1 0 5Z'
const star = 'M0-7Q.8-.8 7 0 .8.8 0 7-.8.8-7 0-.8-.8 0-7Z'
const spots = [[14, 21], [32, 10], [47, 23], [64, 12]]
const scatter = (draw: (i: number) => ReactNode) => spots.map(([x, y], i) => <g key={i} transform={`translate(${x} ${y}) scale(${i % 2 ? 1 : 0.7})`}>{draw(i)}</g>)
const dustArt: Record<LyricDustId, ReactNode> = {
  none: <path d="m33 9 14 14M47 9 33 23" stroke="currentColor" strokeWidth="2" opacity=".5" />,
  dust: Array.from({ length: 14 }, (_, i) => <circle key={i} cx={6 + i * 5.2} cy={16 + Math.sin(i * 2.3) * 8} r={1 + (i % 3) * 0.6} className="fill-lyric" />),
  stars: scatter(() => <path d={star} className="fill-lyric" />),
  embers: Array.from({ length: 11 }, (_, i) => <ellipse key={i} cx={7 + i * 6.6} cy={16 + Math.sin(i * 1.9) * 9} rx="1.4" ry="2.6" fill={i % 3 ? '#ff8a32' : '#ffd36b'} />),
  bubbles: scatter(() => <circle r="6" fill="none" strokeWidth="1.4" className="stroke-lyric" />),
  hearts: scatter(() => <path d={heart} className="fill-ball" />),
  notes: scatter(() => <><ellipse cx="-2" cy="5" rx="3.2" ry="2.4" className="fill-lyric" /><path d="M1 5V-7Q2-3 6-2" fill="none" strokeWidth="1.5" className="stroke-lyric" /></>),
  snow: scatter(() => <path d="M-6 0H6M-3-5.2 3 5.2M3-5.2-3 5.2" stroke="#fff" strokeWidth="1.4" />),
}

const Row = ({ chosen, onClick, art, name, description }: { chosen: boolean; onClick: () => void; art: ReactNode; name: string; description: string }) => (
  <button type="button" aria-pressed={chosen} onClick={onClick} className={cn('flex w-full items-center gap-3 rounded-lg border p-2 text-left', chosen ? 'border-lyric bg-raised' : 'border-transparent hover:bg-raised')}>
    <svg viewBox="0 0 80 38" className="w-20 shrink-0 rounded bg-ink text-mute" aria-hidden="true">{art}</svg>
    <span><span className="block text-sm font-semibold">{name}</span><span className="block text-[13px] leading-snug text-mute">{description}</span></span>
  </button>
)

const AiDirector = ({ studio, ai }: { studio: Studio; ai: boolean }) => {
  const doc = studio.doc as ProjectDoc
  const queryClient = useQueryClient()
  const versions = useQuery({ queryKey: ['versions', studio.id], queryFn: () => api<{ versions: { version: number; createdAt: string }[] }>(`/api/projects/${studio.id}/versions`) })
  const credits = useQuery({ queryKey: ['credits'], queryFn: () => api<{ remainingCredits: number }>('/api/credits') })
  const working = studio.active.some((job) => job.type === 'produce')
  const restore = async (version: number) => {
    try {
      await studio.flush()
      await api(`/api/projects/${studio.id}/versions/${version}/restore`, { method: 'POST' })
      await studio.reload()
      queryClient.invalidateQueries({ queryKey: ['versions', studio.id] })
    } catch (error) { studio.say((error as Error).message, true) }
  }
  return (
    <Fold title="AI director" now={doc.filmSource === 'ai' ? 'Showing' : working ? 'Working' : ''} aside={ai && credits.data ? <span className="text-[13px] text-mute">{credits.data.remainingCredits} credits left</span> : null}>
      <p className="mb-3 text-[13px] text-mute">{ai ? 'Describe a film and the AI codes a one-off version from your pictures, lyrics and this look.' : 'Add XAI_API_KEY to .env and restart to have the AI code a one-off film for this song.'}</p>
      {ai ? <Textarea rows={3} aria-label="Directions for the AI" placeholder="Dark romantic ballad. Slow, rainy, warm light on the chorus." value={doc.instructions || ''} onChange={(event) => studio.change({ instructions: event.target.value }, 'instructions')} /> : null}
      <div className="mt-3"><JobStrip studio={studio} types={['produce']} labels={{ produce: 'Directing your film. This takes a few minutes.' }} /></div>
      {ai && !working ? <Button variant="outline" className="w-full" disabled={!doc.audio} onClick={() => studio.startJob('produce')}><SparklesIcon className="size-4 text-lyric" /> {doc.produced ? 'Direct a new version' : 'Direct my film'}</Button> : null}
      {versions.data?.versions.length ? (
        <ul className="mt-3 space-y-1 text-[13px]">
          {versions.data.versions.map((item) => (
            <li key={item.version} className="flex h-8 items-center justify-between">
              <span>Version {item.version} <span className="text-mute">{item.createdAt ? new Date(item.createdAt).toLocaleDateString() : ''}</span></span>
              {doc.filmSource === 'ai' && doc.version === item.version ? <span className="text-lyric">Showing</span> : <Button size="sm" variant="ghost" onClick={() => restore(item.version)}>Use</Button>}
            </li>
          ))}
        </ul>
      ) : null}
    </Fold>
  )
}

export const StylePanel = ({ studio, transport, ai }: { studio: Studio; transport: Transport; ai: boolean }) => {
  const doc = studio.doc as ProjectDoc
  const aiFilm = doc.filmSource === 'ai'
  const palette = (key: keyof Palette) => (value: string) => studio.change({ palette: { ...doc.palette, [key]: value } }, `palette-${key}`)
  return (
    <>
      <StyleTemplates studio={studio} />
      <FoldAll />
      <Fold title="Background look" now={aiFilm ? 'AI film' : templates.find((look) => look.id === doc.templateId)?.name}>
        {aiFilm ? <p className="mb-3 rounded-lg bg-raised p-3 text-[13px]">You are watching the AI film. Pick a look to go back to the studio version.</p> : null}
        <div className="grid grid-cols-3 gap-1.5">
          {templates.map((look) => {
            const chosen = !aiFilm && doc.templateId === look.id
            return (
              <button key={look.id} type="button" aria-pressed={chosen} title={look.description} onClick={() => studio.change({ templateId: look.id, palette: { ...look.palette }, filmSource: 'studio' })}
                className={cn('overflow-hidden rounded-lg border-2 bg-raised text-left', chosen ? 'border-lyric' : 'border-transparent hover:border-line')}>
                <svg viewBox="0 0 160 90" className="block w-full" aria-hidden="true">{lookArt[look.id](chosen ? doc.palette : look.palette)}</svg>
                <span className="block truncate px-1 py-1 text-center text-xs tracking-tight">{look.name}</span>
              </button>
            )
          })}
        </div>
      </Fold>
      {!aiFilm && doc.templateId === 'blank' ? <BackdropSection studio={studio} /> : null}
      <Fold title="Colours" now={<Dots colors={[doc.palette.light, doc.palette.accent, doc.palette.ball, doc.palette.ink]} />}>
        <div className="grid grid-cols-4">
          <Swatch label="Words" value={doc.palette.light} onChange={palette('light')} />
          <Swatch label="Sung" value={doc.palette.accent} onChange={palette('accent')} />
          <Swatch label="Ball" value={doc.palette.ball} onChange={palette('ball')} />
          <Swatch label="Shadow" value={doc.palette.ink} onChange={palette('ink')} />
        </div>
      </Fold>
      <Fold title="Lyric animation" now={lyricStyles.find((style) => style.id === doc.lyricStyle)?.name}>
        <div className="-mx-2 space-y-1">
          {lyricStyles.map((style) => <Row key={style.id} chosen={doc.lyricStyle === style.id} onClick={() => studio.change({ lyricStyle: style.id })} art={styleArt[style.id]} name={style.name} description={style.description} />)}
        </div>
        <div className="mt-4 space-y-3">
          {!aiFilm && canPlaceLyrics(doc.lyricStyle) ? <Segments label="Position" value={doc.lyricPosition || 'bottom'} options={lyricPositions} onChange={(lyricPosition) => studio.change({ lyricPosition })} /> : null}
          <div role="group" aria-label="Font" className="grid grid-cols-4 gap-1">
            {lyricFonts.map((font) => (
              <button key={font.id} type="button" aria-pressed={doc.lyricFont === font.id} onClick={() => studio.change({ lyricFont: font.id })} className={cn('rounded-lg border py-2 text-center', doc.lyricFont === font.id ? 'border-lyric bg-raised' : 'border-line hover:bg-raised')}>
                <span className="block text-xl" style={{ fontFamily: font.css, fontWeight: 700 }}>Ấg</span>
                <span className="text-xs text-mute">{font.name}</span>
              </button>
            ))}
          </div>
          <Slider label="Size" min={0.7} max={1.25} step={0.05} value={doc.lyricScale || 1} onChange={(lyricScale) => studio.change({ lyricScale }, 'scale')} />
          {!aiFilm ? <Segments label="Lead-in" value={doc.leadIn || 'bar'} options={leadIns} onChange={(leadIn) => studio.change({ leadIn })} /> : null}
          {!aiFilm ? <p className="text-[13px] text-mute">Shows when to come in after a pause of about two beats or more. The bar reaches the first word as it is sung.</p> : null}
        </div>
      </Fold>
      {!aiFilm ? (
        <Fold title="Star dust" now={lyricDusts.find((item) => item.id === (doc.lyricDust || 'dust'))?.name}>
          <div role="group" aria-label="Star dust" className="grid grid-cols-4 gap-1.5">
            {lyricDusts.map((item) => {
              const chosen = (doc.lyricDust || 'dust') === item.id
              return (
                <button key={item.id} type="button" aria-pressed={chosen} onClick={() => studio.change({ lyricDust: item.id })} className={cn('overflow-hidden rounded-lg border-2 bg-raised', chosen ? 'border-lyric' : 'border-transparent hover:border-line')}>
                  <svg viewBox="0 0 80 32" className="block w-full bg-ink text-mute" aria-hidden="true">{dustArt[item.id]}</svg>
                  <span className="block py-1 text-center text-xs">{item.name}</span>
                </button>
              )
            })}
          </div>
        </Fold>
      ) : null}
      {!aiFilm ? (
        <>
          <TitleSection studio={studio} transport={transport} />
          <BrandSection studio={studio} />
          <BarSection studio={studio} transport={transport} />
        </>
      ) : null}
      <AiDirector studio={studio} ai={ai} />
    </>
  )
}

const wave = [5, 9, 14, 20, 16, 22, 13, 17, 10, 14, 7, 4]
const eqArt: Record<EqualizerId, ReactNode> = {
  none: <path d="M28 12 52 32M52 12 28 32" stroke="currentColor" strokeWidth="2" opacity=".5" />,
  bars: wave.map((h, i) => <rect key={i} x={5 + i * 6} y={38 - h} width="4" height={h} rx="1" />),
  mirror: wave.map((h, i) => <rect key={i} x={5 + i * 6} y={21 - h * 0.75} width="4" height={h * 1.5} rx="2" />),
  dots: wave.map((h, i) => Array.from({ length: Math.round(h / 4) }, (_, r) => <rect key={`${i}-${r}`} x={5 + i * 6} y={34 - r * 5} width="4.4" height="3" />)),
  line: <path d="M2 36Q8 36 12 28T22 18 32 24 42 10 52 22 62 30 78 35" fill="none" stroke="currentColor" strokeWidth="2.4" />,
  wave: <><path d="M0 22Q12 4 24 20T48 20 80 22Q66 34 48 24T24 24 0 22Z" opacity=".9" /><path d="M0 22Q12 36 24 24T48 26 80 22Q66 8 48 18T24 20 0 22Z" opacity=".4" /></>,
  ring: Array.from({ length: 24 }, (_, i) => { const a = (i / 24) * Math.PI * 2; const r = 11 + wave[i % 12] * 0.38; return <path key={i} d={`M${40 + Math.cos(a) * 10} ${21 + Math.sin(a) * 10}L${40 + Math.cos(a) * r} ${21 + Math.sin(a) * r}`} stroke="currentColor" strokeWidth="1.8" /> }),
  glow: <><defs><linearGradient id="edge"><stop stopColor="currentColor" /><stop offset=".35" stopColor="currentColor" stopOpacity="0" /><stop offset=".65" stopColor="currentColor" stopOpacity="0" /><stop offset="1" stopColor="currentColor" /></linearGradient></defs><rect width="80" height="42" fill="url(#edge)" /></>,
}

export const EqualizerPanel = ({ studio }: { studio: Studio }) => {
  const doc = studio.doc as ProjectDoc
  const eq = doc.equalizer as EqualizerSettings
  const color = eq.color || doc.palette.accent
  const set = (patch: Partial<EqualizerSettings>) => studio.change({ equalizer: { ...eq, ...patch } }, `eq-${Object.keys(patch)[0]}`)
  return (
    <>
      <Section title="Equalizer">
        <div className="grid grid-cols-3 gap-1.5">
          {equalizers.map((item) => (
            <button key={item.id} type="button" aria-pressed={eq.type === item.id} onClick={() => set({ type: item.id })} className={cn('overflow-hidden rounded-lg border-2 bg-raised', eq.type === item.id ? 'border-lyric' : 'border-transparent hover:border-line')}>
              <svg viewBox="0 0 80 42" className="block w-full bg-ink" style={{ color }} fill="currentColor" aria-hidden="true">{eqArt[item.id]}</svg>
              <span className="block truncate px-1.5 py-1 text-left text-xs">{item.name}</span>
            </button>
          ))}
        </div>
        {!doc.audio ? <p className="mt-3 text-[13px] text-mute">It moves to your backing track, so add one in Audio to see it dance.</p> : null}
      </Section>
      {eq.type !== 'none' ? (
        <Section title="Adjust">
          <div className="space-y-3">
            {eq.type !== 'glow' ? <Segments label="Position" value={eq.position} options={[{ id: 'top', name: 'Top' }, { id: 'middle', name: 'Middle' }, { id: 'bottom', name: 'Bottom' }]} onChange={(position) => set({ position })} /> : null}
            <Slider label="Size" min={0.4} max={1.8} step={0.05} value={eq.size} onChange={(size) => set({ size })} />
            <Slider label="Strength" min={0.1} step={0.05} value={eq.opacity} onChange={(opacity) => set({ opacity })} />
            <div className="flex items-center gap-3 text-[13px]">
              <span className="w-[6.5rem] text-mute">Colour</span>
              <Swatch label="" value={color} onChange={(value) => set({ color: value })} />
              {eq.color ? <Button size="sm" variant="ghost" onClick={() => set({ color: '' })}>Match the look</Button> : <span className="text-mute">Matches the look</span>}
            </div>
          </div>
        </Section>
      ) : null}
    </>
  )
}
