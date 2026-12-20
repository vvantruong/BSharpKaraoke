import fs from 'node:fs/promises'
import path from 'node:path'
import { env } from '../env.js'
import { projectDir, readProjectDoc } from './project-fs.js'
import { db } from '../db/client.js'
import { assets } from '../db/schema.js'
import { eq } from 'drizzle-orm'

export const compileProject = async (userId: string, projectId: string) => {
  const dir = projectDir(userId, projectId)
  const doc = await readProjectDoc(userId, projectId)
  const rows = await db.select().from(assets).where(eq(assets.projectId, projectId))
  const media = rows
    .filter((row) => row.kind === 'still' || row.kind === 'clip')
    .map((row) => ({ id: row.id, kind: row.kind, src: row.relPath }))
  const payload = { ...doc, assets: media }
  const template = await fs.readFile(path.join(env.runtimeDir, 'karaoke.template.html'), 'utf8')
  const html = template
    .replace('{{TITLE}}', doc.title.replace(/</g, ''))
    .replace('{{PROJECT_JSON}}', JSON.stringify(payload))
  await fs.copyFile(path.join(env.runtimeDir, 'sing-along.js'), path.join(dir, 'sing-along.js'))
  await fs.copyFile(path.join(env.runtimeDir, 'film-runtime.js'), path.join(dir, 'film-runtime.js'))
  await fs.writeFile(path.join(dir, 'karaoke.html'), html)
  return path.join(dir, 'karaoke.html')
}
