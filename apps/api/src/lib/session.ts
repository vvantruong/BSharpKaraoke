import type { FastifyReply, FastifyRequest } from 'fastify'
import { fromNodeHeaders } from 'better-auth/node'
import { auth } from '../auth.js'
import { findAgent, isAgentKey } from './agents.js'

declare module 'fastify' {
  interface FastifyContextConfig {
    /** Agent keys may call this route. Every other route refuses them. */
    agent?: boolean
  }
}

export const getSession = async (request: FastifyRequest) =>
  auth.api.getSession({ headers: fromNodeHeaders(request.headers) })

export const requireUser = async (request: FastifyRequest, reply: FastifyReply) => {
  const token = (request.headers.authorization || '').replace(/^Bearer\s+/i, '')
  if (isAgentKey(token)) {
    const agent = await findAgent(token)
    if (!agent) {
      reply.code(401).send({ error: 'This key is not valid. It may have been removed.' })
      return null
    }
    if (!request.routeOptions.config.agent) {
      reply.code(403).send({ error: 'Agents cannot do this' })
      return null
    }
    return agent
  }
  const session = await getSession(request)
  if (!session?.user) {
    reply.code(401).send({ error: 'Sign in required' })
    return null
  }
  if ((session.user as { banned?: boolean }).banned) {
    reply.code(403).send({ error: 'Account disabled' })
    return null
  }
  return { user: session.user as typeof session.user & { role?: string | null }, agent: null }
}

export const requireAdmin = async (request: FastifyRequest, reply: FastifyReply) => {
  const session = await requireUser(request, reply)
  if (!session) return null
  if ((session.user as { role?: string }).role !== 'admin') {
    reply.code(403).send({ error: 'Admin only' })
    return null
  }
  return session
}
