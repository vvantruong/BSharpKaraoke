export type UserRole = 'user' | 'admin'

export type AssetKind = 'audio' | 'still' | 'clip' | 'stem' | 'export'

export const jobTypes = ['analyze', 'compile', 'export', 'separate', 'transcribe', 'align', 'build', 'produce', 'parse'] as const
export type JobType = typeof jobTypes[number]

export type JobStatus = 'queued' | 'running' | 'done' | 'error' | 'cancelled'

export type ProjectFlow = 'full-song'

export type LyricWord = {
  w: string
  fs: number
  fe: number
  /** Aligner confidence, 0 to 1. Dropped once a person sets the time. */
  q?: number
}

export type LyricLine = {
  text: string
  w: LyricWord[]
  chorus?: boolean
}

export type Palette = {
  ink: string
  light: string
  accent: string
  ball: string
}

export const defaultPalette: Palette = {
  ink: '#100c08',
  light: '#f3ead8',
  accent: '#e8c484',
  ball: '#ff2424',
}

/* Looks: how the whole picture is staged. */

export const templates = [
  { id: 'cinematic', name: 'Cinematic', description: 'Full-frame pictures with slow camera moves and film grain.', palette: defaultPalette },
  { id: 'album', name: 'Photo album', description: 'Each picture is a tilted print on warm paper.', palette: { ink: '#2a1c10', light: '#f4ead6', accent: '#d7b07a', ball: '#ff2424' } },
  { id: 'neon', name: 'Neon drive', description: 'Night colours, a glowing horizon and a moving grid.', palette: { ink: '#0b0620', light: '#f6efff', accent: '#ff4fd8', ball: '#35f2ff' } },
  { id: 'vinyl', name: 'Vinyl', description: 'A record spins with your picture on its label.', palette: { ink: '#17120f', light: '#fbf1df', accent: '#ff9d4d', ball: '#ffe066' } },
  { id: 'concert', name: 'Concert', description: 'Stage beams sweep around a big screen of your footage.', palette: { ink: '#060914', light: '#f2f6ff', accent: '#6aa8ff', ball: '#ffd23f' } },
  { id: 'vhs', name: 'VHS tape', description: 'Scanlines, colour bleed and a running tape counter.', palette: { ink: '#0d0f12', light: '#f1f5ea', accent: '#5dffa9', ball: '#ff3b5c' } },
  { id: 'minimal', name: 'Soft focus', description: 'Pictures melt into a blur so the words lead.', palette: { ink: '#141a22', light: '#ffffff', accent: '#ffc7a3', ball: '#ff6b4a' } },
] as const satisfies readonly { id: string; name: string; description: string; palette: Palette }[]
export type TemplateId = typeof templates[number]['id']
export const templateIds = templates.map((item) => item.id) as TemplateId[]

/* Lyric animations. */

export const lyricStyles = [
  { id: 'bounce-ball', name: 'Bouncing ball', description: 'A ball lands on each word as it is sung.' },
  { id: 'fill-sweep', name: 'Colour sweep', description: 'Two rows of words fill with colour.' },
  { id: 'dual-line', name: 'Now and next', description: 'The current line is large with the next one waiting below.' },
  { id: 'word-pop', name: 'Word pop', description: 'Big centred words that light up one at a time.' },
  { id: 'scroll', name: 'Scrolling verse', description: 'The verse rolls upward past the line being sung.' },
] as const
export type LyricStyleId = typeof lyricStyles[number]['id']
export const lyricStyleIds = lyricStyles.map((item) => item.id) as LyricStyleId[]

export const lyricFonts = [
  { id: 'sans', name: 'Be Vietnam', css: '"Be Vietnam Pro", sans-serif' },
  { id: 'rounded', name: 'Baloo', css: '"Baloo 2", "Be Vietnam Pro", sans-serif' },
  { id: 'serif', name: 'Playfair', css: '"Playfair Display", Georgia, serif' },
  { id: 'poster', name: 'Oswald', css: '"Oswald", "Be Vietnam Pro", sans-serif' },
] as const
export type LyricFontId = typeof lyricFonts[number]['id']
export const lyricFontIds = lyricFonts.map((item) => item.id) as LyricFontId[]

/* Equalizers: drawn from the real spectrum of the backing track. */

export const equalizers = [
  { id: 'none', name: 'Off' },
  { id: 'bars', name: 'Bars' },
  { id: 'mirror', name: 'Mirror' },
  { id: 'dots', name: 'LED tower' },
  { id: 'line', name: 'Line' },
  { id: 'wave', name: 'Ribbon' },
  { id: 'ring', name: 'Ring' },
  { id: 'glow', name: 'Edge glow' },
] as const
export type EqualizerId = typeof equalizers[number]['id']
export const equalizerIds = equalizers.map((item) => item.id) as EqualizerId[]
export type EqualizerPosition = 'bottom' | 'middle' | 'top'

export type EqualizerSettings = {
  type: EqualizerId
  position: EqualizerPosition
  /** Empty string follows the accent colour. */
  color: string
  size: number
  opacity: number
}

export const defaultEqualizer: EqualizerSettings = { type: 'none', position: 'bottom', color: '', size: 1, opacity: 0.85 }

/* Backgrounds. */

export type ShotKind = 'title' | 'plate'
export type ShotTransition = 'cut' | 'fade' | 'dissolve'
export type KenBurns = [number, number, number, number, number, number]

export const shotMotions = [
  { id: 'zoom-in', name: 'Zoom in' },
  { id: 'zoom-out', name: 'Zoom out' },
  { id: 'pan-left', name: 'Pan left' },
  { id: 'pan-right', name: 'Pan right' },
  { id: 'still', name: 'Still' },
] as const
export type ShotMotion = typeof shotMotions[number]['id']

export type Shot = {
  id: string
  from: number
  to: number
  kind: ShotKind
  plate?: string
  kb: KenBurns
  trans: ShotTransition
  fade: number
  label: string
  motion?: ShotMotion
  /** 0 to 1 across and down: the part of the picture that stays in frame. */
  focus?: [number, number]
  fit?: 'cover' | 'contain'
  dim?: number
  blur?: number
  mono?: boolean
  /** Seconds to skip at the start of a video. */
  clipStart?: number
}

export const kenBurns = (motion: ShotMotion, [x, y]: [number, number]): KenBurns => {
  if (motion === 'zoom-out') return [1.16, x, y, 1.02, x, y]
  if (motion === 'pan-left') return [1.14, Math.min(1, x + 0.35), y, 1.14, Math.max(0, x - 0.35), y]
  if (motion === 'pan-right') return [1.14, Math.max(0, x - 0.35), y, 1.14, Math.min(1, x + 0.35), y]
  if (motion === 'still') return [1, x, y, 1, x, y]
  return [1.02, x, y, 1.16, x, y]
}

export type ProjectDoc = {
  title: string
  artist: string
  language: string
  duration: number
  fps: number
  width: number
  height: number
  beat: number
  audio: string
  originalAudio?: string
  vocalStem?: string
  instrumentalStem?: string
  flow?: ProjectFlow
  templateId?: TemplateId
  lyricStyle?: LyricStyleId
  lyricFont?: LyricFontId
  lyricScale?: number
  equalizer?: EqualizerSettings
  instructions?: string
  /** 'ai' plays the film Grok coded, 'studio' plays the chosen look. */
  filmSource?: 'studio' | 'ai'
  produced?: boolean
  version?: number
  brand: string
  palette: Palette
  shots: Shot[]
  lyrics: LyricLine[]
}

/** The parts of a project the studio may save. Stems, duration and versions belong to the server. */
export const editableKeys = [
  'title', 'artist', 'language', 'templateId', 'lyricStyle', 'lyricFont', 'lyricScale', 'equalizer',
  'instructions', 'filmSource', 'brand', 'palette', 'shots', 'lyrics',
] as const satisfies readonly (keyof ProjectDoc)[]
export type EditableKey = typeof editableKeys[number]
export type DocPatch = Partial<Pick<ProjectDoc, EditableKey>>

export const defaultMonthlyCredits = 500

export const creditUsd = 0.01

export const ticksPerUsd = 10_000_000_000
