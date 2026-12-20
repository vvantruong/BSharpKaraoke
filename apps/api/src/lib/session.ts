import type { FastifyReply, FastifyRequest } from 'fastify'
import { fromNodeHeaders } from 'better-auth/node'
import { auth } from '../auth.js'

export const getSession = async (request: FastifyRequest) =>
  auth.api.getSession({ headers: fromNodeHeaders(request.headers) })

export const requireUser = async (request: FastifyRequest, reply: FastifyReply) => {
  const session = await getSession(request)
  if (!session?.user) {
    reply.code(401).send({ error: 'Sign in required' })
    return null
  }
  if ((session.user as { banned?: boolean }).banned) {
    reply.code(403).send({ error: 'Account disabled' })
    return null
  }
  return session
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
