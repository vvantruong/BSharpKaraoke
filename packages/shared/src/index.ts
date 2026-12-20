export type UserRole = 'user' | 'admin'

export type AssetKind = 'audio' | 'still' | 'clip' | 'stem' | 'export'

export type JobType = 'analyze' | 'compile' | 'export'

export type JobStatus = 'queued' | 'running' | 'done' | 'error' | 'cancelled'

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
