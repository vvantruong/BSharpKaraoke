import { execFile, spawn } from 'node:child_process'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'

const execFileAsync = promisify(execFile)
export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')

export const run = (command: string, args: string[], onLine?: (line: string) => void) =>
  new Promise<string>((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    const handle = (chunk: Buffer, collect: boolean) => {
      const text = chunk.toString()
      if (collect) stdout += text
      text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).forEach((line) => onLine?.(line))
    }
    child.stdout.on('data', (chunk) => handle(chunk, true))
    child.stderr.on('data', (chunk) => handle(chunk, true))
    child.on('error', reject)
    child.on('close', (code) => {
      if (code === 0) resolve(stdout)
      else reject(new Error(`${command} exited with ${code}`))
    })
  })

export const probeDuration = async (file: string) => {
  const { stdout } = await execFileAsync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file])
  return Number(stdout.trim()) || 0
}

/** The first sound or picture stream of a file. */
export const probeStream = async (file: string, kind: 'a' | 'v') => {
  const { stdout } = await execFileAsync('ffprobe', ['-v', 'error', '-select_streams', `${kind}:0`, '-show_entries', 'stream=codec_name,width,bits_per_raw_sample', '-of', 'json', file])
  const [stream] = (JSON.parse(stdout) as { streams: { codec_name?: string; width?: number; bits_per_raw_sample?: string }[] }).streams
  if (!stream) throw new Error(`${path.basename(file)} has no ${kind === 'a' ? 'sound' : 'picture'}`)
  return { codec: stream.codec_name || '', width: stream.width || 0, bits: Number(stream.bits_per_raw_sample) || 0 }
}

/** A fingerprint of the sound itself, whatever file it is in. */
export const soundPrint = async (file: string, codec: string) => {
  const { stdout } = await execFileAsync('ffmpeg', ['-v', 'error', '-i', file, '-map', '0:a:0', '-c:a', codec, '-f', 'md5', '-'])
  return stdout.trim()
}

/** The loudest moment in dB, where 0 is as loud as a file can hold. */
export const peakOf = async (file: string) => {
  const output = await run('ffmpeg', ['-hide_banner', '-i', file, '-af', 'astats=measure_perchannel=none:measure_overall=Peak_level', '-f', 'null', '-'])
  const peak = Number(output.match(/Peak level dB: (-?[\d.]+)/)?.[1])
  return Number.isFinite(peak) ? peak : 0
}

export const whisperModelPath = () =>
  process.env.WHISPER_MODEL || path.join(repoRoot, 'data/models/ggml-small.bin')

export const ensureWhisperModel = async () => {
  const model = whisperModelPath()
  if (fs.existsSync(model)) return model
  await fsp.mkdir(path.dirname(model), { recursive: true })
  await run('curl', ['-L', '--fail', '-o', model, 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin'])
  return model
}

export const demucsCli = () => path.join(repoRoot, 'node_modules/demucs/dist/cli.js')

/* The Python side: forced alignment and transcription. Set up once with npm run setup:aligner. */
const alignerPython = () => process.env.ALIGNER_PYTHON || path.join(repoRoot, 'data/aligner-venv/bin/python')
export const hasAligner = () => fs.existsSync(alignerPython())

export const runAligner = <T>(script: 'align.py' | 'transcribe.py', input: unknown, onProgress: (value: number) => void) =>
  new Promise<T>((resolve, reject) => {
    const child = spawn(alignerPython(), [path.join(repoRoot, 'apps/worker/aligner', script)], { stdio: ['pipe', 'pipe', 'pipe'] })
    let stdout = ''
    let last = ''
    child.stdout.on('data', (chunk) => { stdout += chunk })
    child.stderr.on('data', (chunk) => {
      String(chunk).split(/\r?\n/).filter(Boolean).forEach((line) => {
        const match = line.match(/^PROGRESS ([\d.]+)/)
        if (match) onProgress(Number(match[1]))
        else last = line
      })
    })
    child.on('error', reject)
    child.on('close', (code) => {
      if (code !== 0) { reject(new Error(last || `${script} stopped with code ${code}`)); return }
      try { resolve(JSON.parse(stdout) as T) } catch (error) { reject(error as Error) }
    })
    child.stdin.end(JSON.stringify(input))
  })
