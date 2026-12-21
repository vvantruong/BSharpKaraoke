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
