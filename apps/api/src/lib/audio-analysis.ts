import { spawn } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'

const RATE = 22050

const decode = (file: string) => new Promise<Int16Array>((resolve, reject) => {
  const child = spawn('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(RATE), '-f', 's16le', '-'], { stdio: ['ignore', 'pipe', 'ignore'] })
  const chunks: Buffer[] = []
  child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk))
  child.on('error', reject)
  child.on('close', (code) => {
    if (code !== 0) { reject(new Error('Could not decode audio')); return }
    const all = Buffer.concat(chunks)
    resolve(new Int16Array(all.buffer.slice(all.byteOffset, all.byteOffset + (all.length & ~1))))
  })
})

const stampFor = async (file: string) => {
  const stat = await fs.stat(file)
  return `${path.basename(file)}:${stat.size}:${Math.round(stat.mtimeMs)}`
}

/* Waveform peaks, 50 per second, 0 to 100. Cached beside the audio file. */
export const PEAK_RATE = 50
export const readPeaks = async (file: string) => {
  const cache = `${file}.peaks.json`
  const stamp = await stampFor(file)
  try {
    const saved = JSON.parse(await fs.readFile(cache, 'utf8')) as { stamp: string; peaks: number[] }
    if (saved.stamp === stamp) return saved.peaks
  } catch {
    // Not measured yet.
  }
  const pcm = await decode(file)
  const size = RATE / PEAK_RATE
  const peaks: number[] = []
  let loudest = 1
  for (let start = 0; start < pcm.length; start += size) {
    let peak = 0
    const end = Math.min(pcm.length, start + size)
    for (let i = Math.floor(start); i < end; i += 1) peak = Math.max(peak, Math.abs(pcm[i]))
    loudest = Math.max(loudest, peak)
    peaks.push(peak)
  }
  const scaled = peaks.map((peak) => Math.round((peak / loudest) * 100))
  await fs.writeFile(cache, JSON.stringify({ stamp, peaks: scaled }))
  return scaled
}

const N = 2048
const BANDS = 48
const FPS = 30

const makeFft = () => {
  const cos = new Float64Array(N / 2)
  const sin = new Float64Array(N / 2)
  for (let i = 0; i < N / 2; i += 1) {
    cos[i] = Math.cos((2 * Math.PI * i) / N)
    sin[i] = Math.sin((2 * Math.PI * i) / N)
  }
  return (re: Float64Array, im: Float64Array) => {
    for (let size = 2; size <= N; size *= 2) {
      const half = size / 2
      const step = N / size
      for (let start = 0; start < N; start += size) {
        for (let k = 0; k < half; k += 1) {
          const [c, s] = [cos[k * step], sin[k * step]]
          const [a, b] = [start + k, start + k + half]
          const tr = re[b] * c + im[b] * s
          const ti = im[b] * c - re[b] * s
          re[b] = re[a] - tr
          im[b] = im[a] - ti
          re[a] += tr
          im[a] += ti
        }
      }
    }
  }
}

const measureSpectrum = (pcm: Int16Array) => {
  const fft = makeFft()
  const bits = Math.log2(N)
  const window = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)))
  const order = Uint16Array.from({ length: N }, (_, i) => {
    let r = 0
    for (let b = 0; b < bits; b += 1) r |= ((i >> b) & 1) << (bits - 1 - b)
    return r
  })
  const edges = Array.from({ length: BANDS + 1 }, (_, i) => 45 * (10000 / 45) ** (i / BANDS))
  const frames = Math.ceil((pcm.length / RATE) * FPS)
  const levels = new Float32Array(frames * BANDS)
  const re = new Float64Array(N)
  const im = new Float64Array(N)
  for (let f = 0; f < frames; f += 1) {
    const start = Math.round((f / FPS) * RATE) - N / 2
    for (let i = 0; i < N; i += 1) {
      re[order[i]] = ((pcm[start + i] || 0) / 32768) * window[i]
    }
    im.fill(0)
    fft(re, im)
    for (let b = 0; b < BANDS; b += 1) {
      const lo = Math.max(1, Math.floor((edges[b] * N) / RATE))
      const hi = Math.max(lo + 1, Math.ceil((edges[b + 1] * N) / RATE))
      let power = 0
      for (let k = lo; k < hi; k += 1) power = Math.max(power, re[k] * re[k] + im[k] * im[k])
      levels[f * BANDS + b] = 10 * Math.log10(power + 1e-9)
    }
  }
  // Each band is scaled to its own loud and quiet moments, so treble moves as much as bass.
  const out = new Uint8Array(levels.length)
  for (let b = 0; b < BANDS; b += 1) {
    const column = Array.from({ length: frames }, (_, f) => levels[f * BANDS + b]).sort((x, y) => x - y)
    const top = Math.max(-20, column[Math.floor(frames * 0.985)] ?? 0)
    const bottom = top - 34
    let held = 0
    for (let f = 0; f < frames; f += 1) {
      const raw = Math.min(1, Math.max(0, (levels[f * BANDS + b] - bottom) / (top - bottom))) ** 1.7
      held = raw > held ? held + (raw - held) * 0.75 : held + (raw - held) * 0.22
      out[f * BANDS + b] = Math.round(held * 255)
    }
  }
  return out
}

/* Writes spectrum.js for the equalizers. Skips the work when the audio has not changed. */
export const writeSpectrum = async (projectDir: string, audio: string, name = 'spectrum.js') => {
  const target = path.join(projectDir, name)
  if (!audio) {
    await fs.writeFile(target, 'window.SPECTRUM = null\n')
    return
  }
  const file = path.join(projectDir, audio)
  try {
    const head = `/* ${await stampFor(file)} */`
    const current = await fs.readFile(target, 'utf8').catch(() => '')
    if (current.startsWith(head)) return
    const data = Buffer.from(measureSpectrum(await decode(file))).toString('base64')
    await fs.writeFile(target, `${head}\nwindow.SPECTRUM = { fps: ${FPS}, bands: ${BANDS}, data: "${data}" }\n`)
  } catch (error) {
    console.error('Spectrum failed', error)
    await fs.writeFile(target, 'window.SPECTRUM = null\n')
  }
}
