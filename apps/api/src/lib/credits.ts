import { and, eq, gte, sql } from 'drizzle-orm'
import { creditUsd, defaultMonthlyCredits, ticksPerUsd } from '@bsharp/shared'
import { db } from '../db/client.js'
import { creditLedger, jobs, user } from '../db/schema.js'
import { env } from '../env.js'
import { newId } from './ids.js'

export type CreditBalance = {
  monthlyCredits: number
  usedCredits: number
  remainingCredits: number
  periodStart: string
}

export type GrokUsage = {
  model: string
  inputTokens: number
  outputTokens: number
  costTicks: number
}

const monthStart = (now = new Date()) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))

export const creditsFromTicks = (ticks: number) => {
  if (ticks <= 0) return 0
  const usd = ticks / ticksPerUsd
  return Math.max(1, Math.ceil(usd / (env.creditUsd || creditUsd)))
}

export const getCreditBalance = async (userId: string): Promise<CreditBalance> => {
  const [row] = await db.select({ monthlyCredits: user.monthlyCredits }).from(user).where(eq(user.id, userId)).limit(1)
  const monthlyCredits = row?.monthlyCredits ?? env.defaultMonthlyCredits ?? defaultMonthlyCredits
  const periodStart = monthStart()
  const [used] = await db.select({
    total: sql<number>`coalesce(sum(${creditLedger.credits}), 0)`,
  }).from(creditLedger).where(and(eq(creditLedger.userId, userId), gte(creditLedger.createdAt, periodStart)))
  const usedCredits = Number(used?.total || 0)
  return {
    monthlyCredits,
    usedCredits,
    remainingCredits: Math.max(0, monthlyCredits - usedCredits),
    periodStart: periodStart.toISOString(),
  }
}

export const requireCredits = async (userId: string) => {
  const balance = await getCreditBalance(userId)
  if (balance.remainingCredits <= 0) {
    throw new Error('No AI credits remaining this month')
  }
  return balance
}

export const recordGrokUsage = async (input: {
  userId: string
  projectId: string
  jobId: string
  kind: string
  usage: GrokUsage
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
    creditsUsed: (job?.creditsUsed || 0) + credits,
    costTicks: (job?.costTicks || 0) + input.usage.costTicks,
    updatedAt: new Date(),
  }).where(eq(jobs.id, input.jobId))
  return { credits, balance: await getCreditBalance(input.userId) }
}
