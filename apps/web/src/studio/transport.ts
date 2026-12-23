import { useSyncExternalStore } from 'react'

/* One clock for the whole studio. The backing track leads and the guide vocal follows it. */
export class Transport {
  readonly backing = new Audio()
  readonly vocal = new Audio()
  duration = 0
  private frames = new Set<(time: number, playing: boolean) => void>()
  private changes = new Set<() => void>()
  private raf = 0
  private at = 0

  constructor() {
    this.backing.preload = 'auto'
    this.vocal.preload = 'auto'
    this.vocal.volume = 0
    this.backing.addEventListener('ended', () => this.pause())
    this.backing.addEventListener('pause', () => this.changed())
    this.backing.addEventListener('loadedmetadata', () => { this.backing.currentTime = this.at })
  }

  get time() { return this.backing.src ? this.backing.currentTime || this.at : this.at }
  get playing() { return !this.backing.paused }

  load(backing: string, vocal: string, duration: number) {
    this.duration = duration
    const swap = (audio: HTMLAudioElement, src: string) => {
      const full = src ? new URL(src, location.href).href : ''
      if (audio.src === full) return
      if (full) audio.src = full
      else audio.removeAttribute('src')
      audio.load()
    }
    if (backing && this.backing.src !== new URL(backing, location.href).href) this.pause()
    swap(this.backing, backing)
    swap(this.vocal, vocal)
  }

  play = async () => {
    if (!this.backing.src) return
    if (this.duration && this.time >= this.duration - 0.05) this.seek(0)
    this.vocal.currentTime = this.time
    await this.backing.play()
    if (this.vocal.src) this.vocal.play().catch(() => undefined)
    this.changed()
    cancelAnimationFrame(this.raf)
    const tick = () => {
      if (!this.playing) return
      if (this.vocal.src && !this.vocal.paused && Math.abs(this.vocal.currentTime - this.backing.currentTime) > 0.08) this.vocal.currentTime = this.backing.currentTime
      this.emit()
      this.raf = requestAnimationFrame(tick)
    }
    tick()
  }

  pause = () => {
    this.backing.pause()
    this.vocal.pause()
    this.at = this.time
    this.changed()
    this.emit()
  }

  toggle = () => { if (this.playing) this.pause(); else this.play().catch(() => this.pause()) }

  seek = (time: number) => {
    this.at = Math.max(0, Math.min(this.duration || time, time))
    if (this.backing.src) this.backing.currentTime = this.at
    if (this.vocal.src) this.vocal.currentTime = this.at
    this.emit()
  }

  setVocal = (volume: number) => { this.vocal.volume = volume; this.changed() }
  setBacking = (volume: number) => { this.backing.volume = volume; this.changed() }

  onFrame = (fn: (time: number, playing: boolean) => void) => {
    this.frames.add(fn)
    return () => { this.frames.delete(fn) }
  }

  onChange = (fn: () => void) => {
    this.changes.add(fn)
    return () => { this.changes.delete(fn) }
  }

  destroy() {
    this.pause()
    this.backing.removeAttribute('src')
    this.vocal.removeAttribute('src')
    this.frames.clear()
    this.changes.clear()
  }

  private emit() { this.frames.forEach((fn) => fn(this.time, this.playing)) }
  private changed() { this.changes.forEach((fn) => fn()) }
}

export const usePlaying = (transport: Transport) => useSyncExternalStore(transport.onChange, () => transport.playing)

/* Re-renders only when the derived value changes, not on every frame. */
export const useAt = <T extends string | number>(transport: Transport, pick: (time: number) => T) =>
  useSyncExternalStore(transport.onFrame, () => pick(transport.time))
