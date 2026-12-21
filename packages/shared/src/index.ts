export type UserRole = 'user' | 'admin'

export type AssetKind = 'audio' | 'still' | 'clip' | 'stem' | 'export'

export type JobType = 'analyze' | 'compile' | 'export' | 'separate' | 'transcribe' | 'align' | 'build' | 'produce'

export type TemplateId = 'cinematic' | 'album'

export type LyricStyleId = 'bounce-ball' | 'fill-sweep' | 'dual-line'

export type JobStatus = 'queued' | 'running' | 'done' | 'error' | 'cancelled'

export type ProjectFlow = 'full-song'

export type LyricWord = {
  w: string
  fs: number
  fe: number
}

export type LyricLine = {
  text: string
  w: LyricWord[]
  chorus?: boolean
}

export type ShotKind = 'title' | 'plate'

export type Shot = {
  id: string
  from: number
  to: number
  kind: ShotKind
  plate?: string
  kb: [number, number, number, number, number, number]
  trans: 'cut' | 'fade'
  fade: number
  label: string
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
  instructions?: string
  produced?: boolean
  version?: number
  brand: string
  palette: {
    ink: string
    light: string
    accent: string
    ball: string
  }
  shots: Shot[]
  lyrics: LyricLine[]
}

export const defaultPalette = {
  ink: '#100c08',
  light: '#f3ead8',
  accent: '#e8c484',
  ball: '#ff2424',
}

export const jobTypes: JobType[] = ['analyze', 'compile', 'export', 'separate', 'transcribe', 'align', 'build', 'produce']

export const templateIds: TemplateId[] = ['cinematic', 'album']

export const lyricStyleIds: LyricStyleId[] = ['bounce-ball', 'fill-sweep', 'dual-line']

export const defaultMonthlyCredits = 500

export const creditUsd = 0.01

export const ticksPerUsd = 10_000_000_000
