import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { LyricLine, LyricWord } from '@bsharp/shared'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

type LyricEditorProps = {
  audioUrl: string
  duration: number
  lyrics: LyricLine[]
  onSave: (lyrics: LyricLine[]) => void
}

type DragMode = 'move' | 'start' | 'end' | 'line'

type DragState = {
  lineIndex: number
  wordIndex: number
  mode: DragMode
  originX: number
  originWords: LyricWord[]
}

const SNAP_WINDOW = 0.09

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

const formatTime = (value: number) => `${Math.floor(value / 60)}:${String(Math.floor(value % 60)).padStart(2, '0')}`

const nearestSnap = (time: number, points: number[]) => {
  let best = time
  let distance = SNAP_WINDOW
  for (const point of points) {
    const delta = Math.abs(point - time)
    if (delta < distance) {
      distance = delta
      best = point
    }
  }
  return best
}

const rebuildLine = (line: LyricLine, words: LyricWord[]): LyricLine => ({
  ...line,
  text: words.map((word) => word.w).join(' '),
  w: words,
})

export const LyricEditor = ({ audioUrl, duration, lyrics, onSave }: LyricEditorProps) => {
  const audioRef = useRef<HTMLAudioElement>(null)
  const scrollerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [peaks, setPeaks] = useState<number[]>([])
  const [onsets, setOnsets] = useState<number[]>([])
  const [lines, setLines] = useState(lyrics)
  const [pixelsPerSecond, setPixelsPerSecond] = useState(72)
  const [currentTime, setCurrentTime] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [snap, setSnap] = useState(true)
  const [dirty, setDirty] = useState(false)
  const [selected, setSelected] = useState<{ lineIndex: number; wordIndex: number } | null>(null)
  const dragRef = useRef<DragState | null>(null)
  const width = Math.max(960, duration * pixelsPerSecond)

  useEffect(() => {
    setLines(lyrics)
    setDirty(false)
  }, [lyrics])

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      const response = await fetch(audioUrl, { credentials: 'include' })
      const buffer = await response.arrayBuffer()
      const context = new AudioContext()
      const decoded = await context.decodeAudioData(buffer.slice(0))
      const channel = decoded.getChannelData(0)
      const buckets = Math.max(800, Math.round(duration * 80))
      const size = Math.floor(channel.length / buckets)
      const nextPeaks: number[] = []
      const energy: number[] = []
      for (let i = 0; i < buckets; i += 1) {
        let peak = 0
        let sum = 0
        const start = i * size
        for (let j = 0; j < size; j += 1) {
          const sample = Math.abs(channel[start + j] || 0)
          peak = Math.max(peak, sample)
          sum += sample
        }
        nextPeaks.push(peak)
        energy.push(sum / Math.max(1, size))
      }
      const nextOnsets: number[] = []
      for (let i = 2; i < energy.length - 2; i += 1) {
        const rise = energy[i] - energy[i - 1]
        if (rise > 0.02 && energy[i] > energy[i - 1] && energy[i] >= energy[i + 1]) {
          nextOnsets.push((i / buckets) * duration)
        }
      }
      if (!cancelled) {
        setPeaks(nextPeaks)
        setOnsets(nextOnsets)
      }
      await context.close()
    }
    load().catch(() => {
      if (!cancelled) setPeaks([])
    })
    return () => {
      cancelled = true
    }
  }, [audioUrl, duration])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const height = 96
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.fillStyle = '#111827'
    ctx.fillRect(0, 0, width, height)
    ctx.fillStyle = '#818cf8'
    const mid = height / 2
    peaks.forEach((peak, index) => {
      const x = (index / Math.max(1, peaks.length)) * width
      const h = Math.max(1, peak * (height - 8))
      ctx.fillRect(x, mid - h / 2, Math.max(1, width / peaks.length), h)
    })
    ctx.fillStyle = 'rgba(232, 196, 132, 0.35)'
    onsets.forEach((onset) => {
      ctx.fillRect(onset * pixelsPerSecond, 0, 1, height)
    })
  }, [peaks, onsets, width, pixelsPerSecond])

  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    const onTime = () => setCurrentTime(audio.currentTime)
    const onEnded = () => setPlaying(false)
    audio.addEventListener('timeupdate', onTime)
    audio.addEventListener('ended', onEnded)
    return () => {
      audio.removeEventListener('timeupdate', onTime)
      audio.removeEventListener('ended', onEnded)
    }
  }, [])

  const snapPoints = useMemo(() => {
    const edges = lines.flatMap((line) => line.w.flatMap((word) => [word.fs, word.fe]))
    return [...onsets, currentTime, ...edges]
  }, [onsets, currentTime, lines])

  const timeFromClientX = (clientX: number) => {
    const scroller = scrollerRef.current
    if (!scroller) return 0
    const rect = scroller.getBoundingClientRect()
    return clamp((clientX - rect.left + scroller.scrollLeft) / pixelsPerSecond, 0, duration)
  }

  const applySnap = (time: number, ignore: number[]) => {
    if (!snap) return time
    return nearestSnap(time, snapPoints.filter((point) => !ignore.some((value) => Math.abs(value - point) < 0.001)))
  }

  const updateWord = (lineIndex: number, wordIndex: number, next: LyricWord) => {
    setLines((current) => current.map((line, li) => {
      if (li !== lineIndex) return line
      const words = line.w.map((word, wi) => (wi === wordIndex ? next : word))
      return rebuildLine(line, words)
    }))
    setDirty(true)
  }

  const handlePlayToggle = async () => {
    const audio = audioRef.current
    if (!audio) return
    if (playing) {
      audio.pause()
      setPlaying(false)
      return
    }
    await audio.play()
    setPlaying(true)
  }

  const handleSeek = (time: number) => {
    const audio = audioRef.current
    if (!audio) return
    audio.currentTime = time
    setCurrentTime(time)
  }

  const handleWaveformPointer = (event: ReactPointerEvent<HTMLDivElement>) => {
    handleSeek(timeFromClientX(event.clientX))
  }

  const handleWordPointerDown = (event: ReactPointerEvent<HTMLElement>, lineIndex: number, wordIndex: number, mode: DragMode) => {
    event.preventDefault()
    event.stopPropagation()
    const line = lines[lineIndex]
    dragRef.current = {
      lineIndex,
      wordIndex,
      mode,
      originX: event.clientX,
      originWords: line.w.map((word) => ({ ...word })),
    }
    setSelected({ lineIndex, wordIndex })
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const handleWordPointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current
    if (!drag) return
    const delta = (event.clientX - drag.originX) / pixelsPerSecond
    const origin = drag.originWords[drag.wordIndex]
    if (drag.mode === 'line') {
      setLines((current) => current.map((line, li) => {
        if (li !== drag.lineIndex) return line
        const words = drag.originWords.map((word) => {
          const length = word.fe - word.fs
          const fs = clamp(applySnap(word.fs + delta, [word.fs, word.fe]), 0, duration - length)
          return { ...word, fs: Number(fs.toFixed(3)), fe: Number((fs + length).toFixed(3)) }
        })
        return rebuildLine(line, words)
      }))
      setDirty(true)
      return
    }
    if (drag.mode === 'move') {
      const length = origin.fe - origin.fs
      const fs = clamp(applySnap(origin.fs + delta, [origin.fs, origin.fe]), 0, duration - length)
      updateWord(drag.lineIndex, drag.wordIndex, { ...origin, fs: Number(fs.toFixed(3)), fe: Number((fs + length).toFixed(3)) })
      return
    }
    if (drag.mode === 'start') {
      const fs = clamp(applySnap(origin.fs + delta, [origin.fs]), 0, origin.fe - 0.06)
      updateWord(drag.lineIndex, drag.wordIndex, { ...origin, fs: Number(fs.toFixed(3)) })
      return
    }
    const fe = clamp(applySnap(origin.fe + delta, [origin.fe]), origin.fs + 0.06, duration)
    updateWord(drag.lineIndex, drag.wordIndex, { ...origin, fe: Number(fe.toFixed(3)) })
  }

  const handleWordPointerUp = () => {
    dragRef.current = null
  }

  const handleWordText = (value: string) => {
    if (!selected) return
    updateWord(selected.lineIndex, selected.wordIndex, { ...lines[selected.lineIndex].w[selected.wordIndex], w: value })
  }

  const handleDropWordOnWaveform = (event: React.DragEvent<HTMLDivElement>, lineIndex: number, wordIndex: number) => {
    event.preventDefault()
    const word = lines[lineIndex].w[wordIndex]
    const length = Math.max(0.12, word.fe - word.fs)
    const fs = clamp(applySnap(timeFromClientX(event.clientX), [word.fs, word.fe]), 0, duration - length)
    updateWord(lineIndex, wordIndex, { ...word, fs: Number(fs.toFixed(3)), fe: Number((fs + length).toFixed(3)) })
    handleSeek(fs)
  }

  return (
    <div className="space-y-4">
      <audio ref={audioRef} src={audioUrl} preload="auto" />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" onClick={handlePlayToggle}>{playing ? 'Pause' : 'Play vocal'}</Button>
        <p className="text-sm text-gray-300">{formatTime(currentTime)} / {formatTime(duration)}</p>
        <label className="flex items-center gap-2 text-sm text-gray-300">
          <input type="checkbox" checked={snap} onChange={(event) => setSnap(event.target.checked)} />
          Snap to audio
        </label>
        <label className="flex items-center gap-2 text-sm text-gray-300">
          Zoom
          <input
            type="range"
            min={36}
            max={140}
            value={pixelsPerSecond}
            aria-label="Timeline zoom"
            onChange={(event) => setPixelsPerSecond(Number(event.target.value))}
          />
        </label>
        <Button type="button" variant="outline" onClick={() => onSave(lines)} disabled={!dirty}>Save timing</Button>
      </div>
      <p className="text-sm text-gray-400">Drag a word along the waveform. It snaps to vocal onsets, the playhead, and nearby words. Drag a word from the list onto the audio to drop it at that time. Hold the edges to change how long the word stays on screen.</p>
      <div ref={scrollerRef} className="overflow-x-auto rounded-lg bg-gray-950 outline -outline-offset-1 outline-white/10">
        <div className="relative" style={{ width }}>
          <div
            className="relative h-24 cursor-pointer"
            onPointerDown={handleWaveformPointer}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault()
              const payload = event.dataTransfer.getData('text/plain')
              const [lineIndex, wordIndex] = payload.split(':').map(Number)
              if (Number.isFinite(lineIndex) && Number.isFinite(wordIndex)) handleDropWordOnWaveform(event, lineIndex, wordIndex)
            }}
            role="slider"
            aria-label="Seek audio"
            aria-valuemin={0}
            aria-valuemax={duration}
            aria-valuenow={currentTime}
            tabIndex={0}
            onKeyDown={(event) => {
              if (event.key === 'ArrowRight') handleSeek(clamp(currentTime + 0.1, 0, duration))
              if (event.key === 'ArrowLeft') handleSeek(clamp(currentTime - 0.1, 0, duration))
            }}
          >
            <canvas ref={canvasRef} className="h-24 w-full" />
            <div className="pointer-events-none absolute inset-y-0 w-px bg-amber-300" style={{ left: currentTime * pixelsPerSecond }} />
          </div>
          <div className="space-y-2 p-2">
            {lines.map((line, lineIndex) => (
              <div key={`${line.text}-${lineIndex}`} className="relative h-10 rounded-md bg-white/5">
                <button
                  type="button"
                  className="absolute top-1 left-1 z-10 rounded bg-gray-900/80 px-1.5 py-0.5 text-[10px] text-gray-400"
                  onPointerDown={(event) => handleWordPointerDown(event, lineIndex, 0, 'line')}
                  onPointerMove={handleWordPointerMove}
                  onPointerUp={handleWordPointerUp}
                >
                  Line {lineIndex + 1}
                </button>
                {line.w.map((word, wordIndex) => {
                  const left = word.fs * pixelsPerSecond
                  const wordWidth = Math.max(28, (word.fe - word.fs) * pixelsPerSecond)
                  const active = selected?.lineIndex === lineIndex && selected.wordIndex === wordIndex
                  const live = currentTime >= word.fs && currentTime <= word.fe
                  return (
                    <button
                      key={`${word.w}-${wordIndex}`}
                      type="button"
                      draggable
                      aria-label={`${word.w} at ${word.fs.toFixed(2)} seconds`}
                      className={cn(
                        'absolute top-1 flex h-8 items-center overflow-hidden rounded-md px-2 text-xs font-medium text-white',
                        live ? 'bg-indigo-500' : 'bg-indigo-500/70',
                        active ? 'outline outline-2 outline-amber-300' : 'outline outline-1 outline-white/10',
                      )}
                      style={{ left, width: wordWidth }}
                      onPointerDown={(event) => handleWordPointerDown(event, lineIndex, wordIndex, 'move')}
                      onPointerMove={handleWordPointerMove}
                      onPointerUp={handleWordPointerUp}
                      onDragStart={(event) => {
                        event.dataTransfer.setData('text/plain', `${lineIndex}:${wordIndex}`)
                      }}
                    >
                      <span
                        className="absolute inset-y-0 left-0 w-1.5 cursor-ew-resize bg-white/30"
                        onPointerDown={(event) => handleWordPointerDown(event, lineIndex, wordIndex, 'start')}
                      />
                      <span className="truncate">{word.w}</span>
                      <span
                        className="absolute inset-y-0 right-0 w-1.5 cursor-ew-resize bg-white/30"
                        onPointerDown={(event) => handleWordPointerDown(event, lineIndex, wordIndex, 'end')}
                      />
                    </button>
                  )
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="rounded-lg border border-dashed border-white/15 p-3">
        {selected ? (
          <label className="block text-sm text-gray-300">
            Selected word
            <input
              className="mt-1 block w-full rounded-md bg-white/5 px-3 py-1.5 text-white outline-1 -outline-offset-1 outline-white/10"
              value={lines[selected.lineIndex]?.w[selected.wordIndex]?.w || ''}
              onChange={(event) => handleWordText(event.target.value)}
            />
          </label>
        ) : <p className="text-sm text-gray-500">Select a word to edit its text.</p>}
      </div>
    </div>
  )
}
