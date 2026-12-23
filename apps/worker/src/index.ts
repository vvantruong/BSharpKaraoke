import path from 'node:path'
import dotenv from 'dotenv'
import { drizzle } from 'drizzle-orm/node-postgres'
import { and, eq } from 'drizzle-orm'
import pg from 'pg'
import { fileURLToPath } from 'node:url'
import { jobs } from '../../api/src/db/schema.js'
import { runAlign, runBuild, runExport, runParse, runPreview, runSeparate, runTranscribe } from './pipeline.js'
import { cleanSheet, runProduce } from './produce.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
dotenv.config({ path: path.join(root, '.env') })

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 4 })
const db = drizzle({ client: pool })

const tick = async () => {
  const claimed = await pool.query(`
    update jobs set status = 'running', updated_at = now()
    where id = (
      select id from jobs where status = 'queued' order by agent, created_at asc for update skip locked limit 1
    )
    returning *
  `)
  const row = claimed.rows[0] as { id: string } | undefined
  if (!row) return false
  const [job] = await db.select().from(jobs).where(eq(jobs.id, row.id)).limit(1)
  if (!job) return true
  try {
    if (job.type === 'separate') await runSeparate(db, job)
    else if (job.type === 'transcribe') await runTranscribe(db, job)
    else if (job.type === 'parse') await runParse(db, job, (sheet) => cleanSheet(db, job, sheet))
    else if (job.type === 'align') await runAlign(db, job)
    else if (job.type === 'export') await runExport(db, job)
    else if (job.type === 'preview') await runPreview(db, job)
    else if (job.type === 'produce') await runProduce(db, job)
    else await runBuild(db, job)
    await db.update(jobs).set({ status: 'done', progress: 1, updatedAt: new Date() }).where(and(eq(jobs.id, job.id), eq(jobs.status, 'running')))
  } catch (error) {
    console.error(error)
    await db.update(jobs).set({ status: 'error', error: String((error as Error).message || error), updatedAt: new Date() }).where(eq(jobs.id, job.id))
  }
  return true
}

// Jobs left running by a worker that was stopped would block the studio forever.
await pool.query(`update jobs set status = 'error', error = 'The worker restarted. Try again.', updated_at = now() where status = 'running'`)

console.log('BSharp worker started')

// A long wait or a slow step is not a dead job. The studio gives up on one that is silent for 10 minutes.
setInterval(() => {
  pool.query(`update jobs set updated_at = now() where status in ('queued', 'running')`).catch((error) => console.error(error))
}, 60_000)

// One job at a time: splitting, syncing and exporting each use most of the computer.
for (;;) {
  const worked = await tick().catch((error) => { console.error(error); return false })
  if (!worked) await new Promise((resolve) => { setTimeout(resolve, 1000) })
}
