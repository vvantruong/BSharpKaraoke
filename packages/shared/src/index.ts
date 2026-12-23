export * from './scenes.js'

export type UserRole = 'user' | 'admin'

export type AssetKind = 'audio' | 'still' | 'clip' | 'stem' | 'export'

export const jobTypes = ['analyze', 'compile', 'export', 'separate', 'transcribe', 'align', 'build', 'produce', 'parse', 'preview'] as const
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

/** Words worth a second look: the aligner was unsure, or there is a hole inside the line. */
export const needsCheck = (line: LyricLine, wi: number) => {
  const word = line.w[wi]
  if (word.q === undefined) return false
  return word.q < 0.3 || (wi > 0 && word.fs - line.w[wi - 1].fs > 4.5)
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
  { id: 'sunset', name: 'Neon sunset', description: 'A striped sun sinks behind glowing peaks as the grid rolls in.', palette: { ink: '#160a2e', light: '#fff3fb', accent: '#ff6a9a', ball: '#ffb52e' } },
  { id: 'tunnel', name: 'Neon tunnel', description: 'Glowing frames rush past as you fly through.', palette: { ink: '#050a1f', light: '#effcff', accent: '#2fe6ff', ball: '#b14dff' } },
  { id: 'highway', name: 'Neon highway', description: 'Light trails streak by on a night road.', palette: { ink: '#0a0716', light: '#fff8f0', accent: '#ff9a3d', ball: '#ff3d7f' } },
  { id: 'waves', name: 'Neon waves', description: 'Lines of light ripple and jump with the music.', palette: { ink: '#071019', light: '#f3fff9', accent: '#4dffb8', ball: '#4d8dff' } },
  { id: 'vinyl', name: 'Vinyl', description: 'A record spins with your picture on its label.', palette: { ink: '#17120f', light: '#fbf1df', accent: '#ff9d4d', ball: '#ffe066' } },
  { id: 'concert', name: 'Concert', description: 'Stage beams sweep around a big screen of your footage.', palette: { ink: '#060914', light: '#f2f6ff', accent: '#6aa8ff', ball: '#ffd23f' } },
  { id: 'vhs', name: 'VHS tape', description: 'Scanlines, colour bleed and a running tape counter.', palette: { ink: '#0d0f12', light: '#f1f5ea', accent: '#5dffa9', ball: '#ff3b5c' } },
  { id: 'minimal', name: 'Soft focus', description: 'Pictures melt into a blur so the words lead.', palette: { ink: '#141a22', light: '#ffffff', accent: '#ffc7a3', ball: '#ff6b4a' } },
  { id: 'blossom', name: 'Blossom', description: 'Pink petals drift down over your pictures.', palette: { ink: '#2b1526', light: '#fff6f8', accent: '#ff9dbd', ball: '#ff4f7b' } },
  { id: 'lantern', name: 'Lantern night', description: 'Paper lanterns rise into a moonlit sky.', palette: { ink: '#0d1230', light: '#fff4e0', accent: '#ffb04a', ball: '#ff5a3c' } },
  { id: 'rain', name: 'Rainy window', description: 'Drops run down the glass in front of blurred pictures.', palette: { ink: '#0d1820', light: '#f0f7fb', accent: '#8fd0ea', ball: '#ffb454' } },
  { id: 'lights', name: 'City lights', description: 'Big soft night lights that swell with the music.', palette: { ink: '#120d1f', light: '#fff7ec', accent: '#ffb865', ball: '#ff5c8a' } },
  { id: 'aurora', name: 'Northern lights', description: 'Ribbons of colour wave across a starry sky.', palette: { ink: '#07142a', light: '#f0fffb', accent: '#5ff0b8', ball: '#a07bff' } },
  { id: 'film', name: 'Old film', description: 'Sepia pictures with flicker, dust and scratches.', palette: { ink: '#1c130a', light: '#fbf0d9', accent: '#e3b673', ball: '#ff5a3c' } },
  { id: 'blank', name: 'Blank', description: 'A plain colour or gradient with no pictures.', palette: { ink: '#10131f', light: '#ffffff', accent: '#ffd76a', ball: '#ff5a7a' } },
] as const satisfies readonly { id: string; name: string; description: string; palette: Palette }[]
export type TemplateId = typeof templates[number]['id']
export const templateIds = templates.map((item) => item.id) as TemplateId[]

/** What the Blank look is painted with. Solid uses the first colour only. */
export type Backdrop = {
  kind: 'solid' | 'linear' | 'radial'
  colors: string[]
  /** Degrees, 0 runs left to right and 90 top to bottom. */
  angle: number
  /** The gradient slowly turns. */
  drift: boolean
}
export const defaultBackdrop: Backdrop = { kind: 'linear', colors: ['#2b1b5e', '#c2487e'], angle: 90, drift: false }
export const backdropPresets = [
  { name: 'Dusk', colors: ['#2b1b5e', '#c2487e'] },
  { name: 'Ocean', colors: ['#06283d', '#1f8a9c'] },
  { name: 'Sunrise', colors: ['#7a2f5b', '#e0694f', '#f3b562'] },
  { name: 'Forest', colors: ['#0b2b26', '#3f7d58'] },
  { name: 'Candy', colors: ['#8a4fd0', '#f07bb0'] },
  { name: 'Aurora', colors: ['#0b1d3a', '#1b8a78', '#6b4fc0'] },
  { name: 'Rose', colors: ['#5c1a33', '#d9667b'] },
  { name: 'Night', colors: ['#05060d', '#2a3358'] },
] as const

/* Lyric animations. */

export const lyricStyles = [
  { id: 'bounce-ball', name: 'Bouncing ball', description: 'A ball lands on each word as it fills with colour.' },
  { id: 'fill-sweep', name: 'Colour sweep', description: 'Two rows of words fill with colour.' },
  { id: 'dual-line', name: 'Now and next', description: 'A large line fills with colour, the next one waits below.' },
  { id: 'word-pop', name: 'Word pop', description: 'Big centred words that pop up and fill with colour.' },
  { id: 'scroll', name: 'Scrolling verse', description: 'The verse rolls upward as the current line fills with colour.' },
] as const
export type LyricStyleId = typeof lyricStyles[number]['id']
export const lyricStyleIds = lyricStyles.map((item) => item.id) as LyricStyleId[]

export const lyricFonts = [
  { id: 'sans', name: 'Be Vietnam', css: '"Be Vietnam Pro", sans-serif' },
  { id: 'rounded', name: 'Baloo', css: '"Baloo 2", "Be Vietnam Pro", sans-serif' },
  { id: 'serif', name: 'Playfair', css: '"Playfair Display", Georgia, serif' },
  { id: 'poster', name: 'Oswald', css: '"Oswald", "Be Vietnam Pro", sans-serif' },
] as const
/** Particles that lift off words as they are sung, in every lyric animation. */
export const lyricDusts = [
  { id: 'none', name: 'Off' },
  { id: 'dust', name: 'Star dust' },
  { id: 'stars', name: 'Stars' },
  { id: 'embers', name: 'Embers' },
  { id: 'bubbles', name: 'Bubbles' },
  { id: 'hearts', name: 'Hearts' },
  { id: 'notes', name: 'Notes' },
  { id: 'snow', name: 'Snow' },
] as const
export type LyricDustId = typeof lyricDusts[number]['id']
export const lyricDustIds = lyricDusts.map((item) => item.id) as LyricDustId[]

/** How a singer is told a line is coming after a break. */
export const leadIns = [
  { id: 'none', name: 'Off' },
  { id: 'bar', name: 'Bar' },
  { id: 'dots', name: 'Beat dots' },
] as const
export type LeadInId = typeof leadIns[number]['id']
export const leadInIds = leadIns.map((item) => item.id) as LeadInId[]

/** Who rides the progress bar between verses. */
export const barMascots = [
  { id: 'none', name: 'Nobody' },
  { id: 'fire', name: 'Fire' },
  { id: 'cat', name: 'Cat' },
  { id: 'bunny', name: 'Bunny' },
  { id: 'duck', name: 'Duck' },
  { id: 'ghost', name: 'Ghost' },
  { id: 'heart', name: 'Heart' },
  { id: 'rocket', name: 'Rocket' },
  { id: 'note', name: 'Note' },
  { id: 'guitar', name: 'Guitar' },
  { id: 'mic', name: 'Mic' },
  { id: 'piano', name: 'Piano' },
  { id: 'drum', name: 'Drum' },
  { id: 'record', name: 'Record' },
  { id: 'disco', name: 'Disco ball' },
  { id: 'star', name: 'Star' },
] as const
export type BarMascotId = typeof barMascots[number]['id']
export const barMascotIds = barMascots.map((item) => item.id) as BarMascotId[]

export type BarSettings = {
  mascot: BarMascotId
  font: 'mono' | 'song'
  /** Asset id of an uploaded logo, or empty. */
  logo: string
  /** Leaves the name and logo off the bar. The watermark still shows them. */
  hideBrand?: boolean
  /** Empty colours follow the look. */
  fill: string
  badge: string
  text: string
}
/** The brand name and logo, kept in a corner for the whole song. */
export const watermarkCorners = [
  { id: 'none', name: 'Off' },
  { id: 'top-left', name: 'Top left' },
  { id: 'top-right', name: 'Top right' },
  { id: 'bottom-left', name: 'Bottom left' },
  { id: 'bottom-right', name: 'Bottom right' },
] as const
export type WatermarkCorner = typeof watermarkCorners[number]['id']
export const watermarkCornerIds = watermarkCorners.map((item) => item.id) as WatermarkCorner[]
export type Watermark = {
  corner: WatermarkCorner
  show: 'both' | 'logo' | 'name'
  /** 1 is the normal size. */
  size: number
  opacity: number
}
export const defaultWatermark: Watermark = { corner: 'none', show: 'both', size: 1, opacity: 0.7 }

export const defaultBar: BarSettings = { mascot: 'fire', font: 'mono', logo: '', fill: '', badge: '', text: '' }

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
  /** Which key or version this is, on the title card under the artist. Each version has its own. */
  subtitle?: string
  /** One line under the artist on the title card, such as who wrote the song. */
  credits?: string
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
  lyricDust?: LyricDustId
  leadIn?: LeadInId
  equalizer?: EqualizerSettings
  instructions?: string
  /** 'ai' plays the film Grok coded, 'studio' plays the chosen look. */
  filmSource?: 'studio' | 'ai'
  produced?: boolean
  version?: number
  brand: string
  bar?: BarSettings
  watermark?: Watermark
  backdrop?: Backdrop
  palette: Palette
  shots: Shot[]
  lyrics: LyricLine[]
}

/** The parts of a project the studio may save. Stems, duration and versions belong to the server. */
export const editableKeys = [
  'title', 'artist', 'subtitle', 'credits', 'language', 'templateId', 'lyricStyle', 'lyricFont', 'lyricScale', 'lyricDust', 'leadIn', 'equalizer',
  'instructions', 'filmSource', 'brand', 'bar', 'watermark', 'backdrop', 'palette', 'shots', 'lyrics',
] as const satisfies readonly (keyof ProjectDoc)[]
export type EditableKey = typeof editableKeys[number]
export type DocPatch = Partial<Pick<ProjectDoc, EditableKey>>

/** Another key of the same song. Everything it does not hold comes from the master. */
export type SongVersion = {
  id: string
  subtitle: string
  audio: { path: string; name: string; duration: number } | null
  /** A guide in the same key. Only heard in the studio. */
  vocal: { path: string; name: string; duration: number } | null
  /** Seconds the audio starts after the master, when that can be told. */
  lateBy: number
  problem: 'no-audio' | 'length' | 'master-changed' | null
}

/** Seconds a version may differ from the master before the lyrics drift. Encoders pad files a little. */
export const MAX_LENGTH_GAP = 0.5

export const withVersion = (doc: ProjectDoc, version: SongVersion): ProjectDoc => ({
  ...doc,
  subtitle: version.subtitle,
  audio: version.audio?.path || '',
  instrumentalStem: version.audio?.path,
  vocalStem: version.vocal?.path,
  originalAudio: '',
})

export const defaultMonthlyCredits = 500

export const creditUsd = 0.01

export const ticksPerUsd = 10_000_000_000
