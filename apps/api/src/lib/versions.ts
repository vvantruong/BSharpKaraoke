import fs from 'node:fs/promises'
import path from 'node:path'
import { and, asc, eq } from 'drizzle-orm'
import { db } from '../db/client.js'
import { projectVersions } from '../db/schema.js'
import { newId } from './ids.js'
import { projectDir, readFilmJs, readProjectDoc, writeFilmJs, writeProjectDoc } from './project-fs.js'
import type { ProjectDoc } from '@bsharp/shared'

export type FilmVersion = {
  version: number
  createdAt: string
  templateId?: string
  lyricStyle?: string
}

const versionsDir = (userId: string, projectId: string) => path.join(projectDir(userId, projectId), 'versions')

const versionDir = (userId: string, projectId: string, version: number) =>
  path.join(versionsDir(userId, projectId), String(version))

const listDiskVersions = async (userId: string, projectId: string): Promise<FilmVersion[]> => {
  const root = versionsDir(userId, projectId)
  let names: string[] = []
  try {
    names = await fs.readdir(root)
  } catch {
    return []
  }
  const rows: FilmVersion[] = []
  for (const name of names.sort((a, b) => Number(a) - Number(b))) {
    try {
      const meta = JSON.parse(await fs.readFile(path.join(root, name, 'meta.json'), 'utf8')) as FilmVersion
      rows.push(meta)
    } catch {
      const version = Number(name)
      if (version) rows.push({ version, createdAt: '' })
    }
  }
  return rows
}

export const listFilmVersions = async (userId: string, projectId: string): Promise<FilmVersion[]> => {
  const rows = await db.select().from(projectVersions).where(eq(projectVersions.projectId, projectId)).orderBy(asc(projectVersions.version))
  if (rows.length) {
    return rows.map((row) => ({
      version: row.version,
      createdAt: row.createdAt.toISOString(),
      templateId: row.templateId,
      lyricStyle: row.lyricStyle,
    }))
  }
  return listDiskVersions(userId, projectId)
}

export const snapshotFilmVersion = async (userId: string, projectId: string, version: number) => {
  const doc = await readProjectDoc(userId, projectId)
  const filmJs = await readFilmJs(userId, projectId)
  const meta: FilmVersion = {
    version,
    createdAt: new Date().toISOString(),
    templateId: doc.templateId,
    lyricStyle: doc.lyricStyle,
  }
  const [existing] = await db.select().from(projectVersions).where(and(eq(projectVersions.projectId, projectId), eq(projectVersions.version, version))).limit(1)
  if (existing) {
    await db.update(projectVersions).set({
      doc,
      filmJs,
      templateId: doc.templateId || 'cinematic',
      lyricStyle: doc.lyricStyle || 'bounce-ball',
    }).where(eq(projectVersions.id, existing.id))
  } else {
    await db.insert(projectVersions).values({
      id: newId(),
      projectId,
      version,
      doc,
      filmJs,
      templateId: doc.templateId || 'cinematic',
      lyricStyle: doc.lyricStyle || 'bounce-ball',
    })
  }
  const dest = versionDir(userId, projectId, version)
  await fs.mkdir(dest, { recursive: true })
  await fs.writeFile(path.join(dest, 'meta.json'), JSON.stringify(meta, null, 2))
  if (filmJs) await fs.writeFile(path.join(dest, 'film.js'), filmJs)
  return meta
}

export const restoreFilmVersion = async (userId: string, projectId: string, version: number) => {
  const [row] = await db.select().from(projectVersions).where(and(eq(projectVersions.projectId, projectId), eq(projectVersions.version, version))).limit(1)
  if (row) {
    const doc = row.doc as ProjectDoc
    doc.produced = true
    doc.filmSource = 'ai'
    doc.version = version
    await writeProjectDoc(userId, projectId, doc)
    if (row.filmJs) await writeFilmJs(userId, projectId, row.filmJs)
    return doc
  }
  const dir = projectDir(userId, projectId)
  const source = versionDir(userId, projectId, version)
  await fs.access(path.join(source, 'film.js'))
  const filmJs = await fs.readFile(path.join(source, 'film.js'), 'utf8')
  await writeFilmJs(userId, projectId, filmJs)
  try {
    const doc = JSON.parse(await fs.readFile(path.join(source, 'project.json'), 'utf8')) as ProjectDoc
    doc.produced = true
    doc.filmSource = 'ai'
    doc.version = version
    await writeProjectDoc(userId, projectId, doc)
    return doc
  } catch {
    const doc = await readProjectDoc(userId, projectId)
    doc.produced = true
    doc.filmSource = 'ai'
    doc.version = version
    await writeProjectDoc(userId, projectId, doc)
    return doc
  }
}
