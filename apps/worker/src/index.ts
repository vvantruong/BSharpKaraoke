import path from 'node:path'
import dotenv from 'dotenv'
import { drizzle } from 'drizzle-orm/node-postgres'
import { eq } from 'drizzle-orm'
import pg from 'pg'
import { fileURLToPath } from 'node:url'
import { jobs } from '../../api/src/db/schema.js'
import { runAlign, runBuild, runExport, runSeparate, runTranscribe } from './pipeline.js'
import { runProduce } from './produce.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
dotenv.config({ path: path.join(root, '.env') })

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 4 })
const db = drizzle({ client: pool })

const tick = async () => {
  const claimed = await pool.query(`
    update jobs set status = 'running', updated_at = now()
    where id = (
      select id from jobs where status = 'queued' order by created_at asc for update skip locked limit 1
    )
    returning *
  `)
  const row = claimed.rows[0] as { id: string } | undefined
  if (!row) return
  const [job] = await db.select().from(jobs).where(eq(jobs.id, row.id)).limit(1)
  if (!job) return
  try {
    if (job.type === 'separate') await runSeparate(db, job)
    else if (job.type === 'transcribe') await runTranscribe(db, job)
    else if (job.type === 'align') await runAlign(db, job)
    else if (job.type === 'export') await runExport(db, job)
    else if (job.type === 'produce') await runProduce(db, job)
    else await runBuild(db, job)
    await db.update(jobs).set({ status: 'done', progress: 1, updatedAt: new Date() }).where(eq(jobs.id, job.id))
  } catch (error) {
    console.error(error)
    await db.update(jobs).set({ status: 'error', error: String((error as Error).message || error), updatedAt: new Date() }).where(eq(jobs.id, job.id))
  }
}

console.log('BSharp worker started')
setInterval(() => { tick().catch((error) => console.error(error)) }, 1000)
