import { and, eq, gte, sql } from 'drizzle-orm'
import { creditLedger, jobs, user } from '../../api/src/db/schema.js'
import { newId } from '../../api/src/lib/ids.js'

type Db = {
  select: any
  update: any
  insert: any
}

const ticksPerUsd = 10_000_000_000
const creditUsd = () => Number(process.env.CREDIT_USD || 0.01)
const monthStart = () => {
  const now = new Date()
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
}

export const envCredits = {
  ticksPerUsd,
}

export const creditsFromTicks = (ticks: number) => {
  if (ticks <= 0) return 0
  return Math.max(1, Math.ceil((ticks / ticksPerUsd) / creditUsd()))
}

export const remainingCredits = async (db: Db, userId: string) => {
  const [row] = await db.select({ monthlyCredits: user.monthlyCredits }).from(user).where(eq(user.id, userId)).limit(1)
  const monthly = Number(row?.monthlyCredits || process.env.DEFAULT_MONTHLY_CREDITS || 500)
  const [used] = await db.select({
    total: sql<number>`coalesce(sum(${creditLedger.credits}), 0)`,
  }).from(creditLedger).where(and(eq(creditLedger.userId, userId), gte(creditLedger.createdAt, monthStart())))
  return Math.max(0, monthly - Number(used?.total || 0))
}

export const recordGrokUsage = async (db: Db, input: {
  userId: string
  projectId: string
  jobId: string
  kind: string
  usage: { model: string; inputTokens: number; outputTokens: number; costTicks: number }
}) => {
  const credits = creditsFromTicks(input.usage.costTicks)
  await db.insert(creditLedger).values({
    id: newId(),
    userId: input.userId,
    projectId: input.projectId,
    jobId: input.jobId,
    kind: input.kind,
    model: input.usage.model,
    inputTokens: input.usage.inputTokens,
    outputTokens: input.usage.outputTokens,
    costTicks: input.usage.costTicks,
    credits,
  })
  const [job] = await db.select({ creditsUsed: jobs.creditsUsed, costTicks: jobs.costTicks }).from(jobs).where(eq(jobs.id, input.jobId)).limit(1)
  await db.update(jobs).set({
    creditsUsed: Number(job?.creditsUsed || 0) + credits,
    costTicks: Number(job?.costTicks || 0) + input.usage.costTicks,
    updatedAt: new Date(),
  }).where(eq(jobs.id, input.jobId))
  return credits
}
