import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { db } from '../db/client.js'
import { agentKeys, user } from '../db/schema.js'
import { env } from '../env.js'
import { newId } from './ids.js'

const PREFIX = 'bsk_'
const hashOf = (key: string) => createHash('sha256').update(key).digest('hex')

export const isAgentKey = (token: string) => token.startsWith(PREFIX)

export const createAgentKey = async (userId: string, name: string) => {
  const key = `${PREFIX}${randomBytes(32).toString('base64url')}`
  const id = newId()
  await db.insert(agentKeys).values({ id, userId, name, hash: hashOf(key) })
  return { id, key }
}

const ownerOf = async (where: ReturnType<typeof eq>) => {
  const [row] = await db.select({ key: agentKeys, user }).from(agentKeys).innerJoin(user, eq(user.id, agentKeys.userId)).where(where).limit(1)
  if (!row || row.user.banned) return null
  // An agent never gets admin rights, whoever made the key.
  return { user: { ...row.user, role: 'user' as string | null }, agent: { id: row.key.id, name: row.key.name, lastUsedAt: row.key.lastUsedAt } }
}

export const findAgent = async (token: string) => {
  const found = await ownerOf(eq(agentKeys.hash, hashOf(token)))
  if (found && Date.now() - (found.agent.lastUsedAt?.getTime() || 0) > 60_000) {
    await db.update(agentKeys).set({ lastUsedAt: new Date() }).where(eq(agentKeys.id, found.agent.id))
  }
  return found
}

/* Links an agent's computer can use to send or fetch one file without holding the key. */

export type FileLink = { agent: string; project: string; expires: number } & (
  | { kind: 'upload'; id: string; role: string; filename: string; version?: string }
  | { kind: 'download'; path: string; name: string }
)

const sign = (body: string) => createHmac('sha256', env.authSecret).update(`agent-file:${body}`).digest()

export const signLink = (link: FileLink) => {
  const body = Buffer.from(JSON.stringify(link)).toString('base64url')
  return `${body}.${sign(body).toString('base64url')}`
}

export const readLink = async (token: string) => {
  const [body = '', signature = ''] = token.split('.')
  const given = Buffer.from(signature, 'base64url')
  const real = sign(body)
  if (given.length !== real.length || !timingSafeEqual(given, real)) return null
  const link = JSON.parse(Buffer.from(body, 'base64url').toString()) as FileLink
  if (link.expires < Date.now()) return null
  // Removing the key also ends every link made with it.
  return (await ownerOf(eq(agentKeys.id, link.agent))) ? link : null
}
