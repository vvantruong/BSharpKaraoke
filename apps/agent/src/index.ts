import http from 'node:http'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { env } from './env.js'
import { checkKey, studioFor } from './studio.js'
import { buildServer } from './tools.js'

/* The only part of the studio an agent talks to: the tools at /mcp, and one-file links at /files. */

const say = (res: http.ServerResponse, status: number, error: string, headers: http.OutgoingHttpHeaders = {}) => {
  res.writeHead(status, { 'Content-Type': 'application/json', ...headers })
  res.end(JSON.stringify({ error }))
}

const pick = (headers: http.IncomingHttpHeaders, names: string[]) =>
  Object.fromEntries(names.filter((name) => headers[name] !== undefined).map((name) => [name, headers[name]]))

const passFile = (req: http.IncomingMessage, res: http.ServerResponse, token: string) => {
  const upstream = http.request(`${env.apiUrl}/api/agent/files/${token}`, {
    method: req.method,
    headers: pick(req.headers, ['content-length', 'transfer-encoding']),
  }, (answer) => {
    res.writeHead(answer.statusCode || 502, pick(answer.headers, ['content-type', 'content-length', 'content-disposition']))
    answer.pipe(res)
  })
  upstream.on('error', () => { if (res.headersSent) res.destroy(); else say(res, 502, 'The karaoke studio is not running') })
  req.on('error', () => upstream.destroy())
  res.on('close', () => { if (!res.writableFinished) upstream.destroy() })
  req.pipe(upstream)
}

const handleTools = async (req: http.IncomingMessage, res: http.ServerResponse) => {
  const key = (req.headers.authorization || '').replace(/^Bearer\s+/i, '')
  const state = await checkKey(key)
  if (state === 'offline') return say(res, 503, 'The karaoke studio is not running')
  if (state === 'bad-key') return say(res, 401, 'A valid agent key is required', { 'WWW-Authenticate': 'Bearer' })
  if (req.method !== 'POST') return say(res, 405, 'Use POST', { Allow: 'POST' })
  // Nothing is kept between requests, so a restart never breaks a connected agent.
  const server = buildServer(studioFor(key))
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
  res.on('close', () => { transport.close(); server.close() })
  await server.connect(transport)
  await transport.handleRequest(req, res)
}

const server = http.createServer((req, res) => {
  const path = (req.url || '/').split('?')[0]
  // Through the tunnel, a plain http address would send the key unprotected. Refusing makes the mistake show.
  if (req.headers['x-forwarded-proto'] === 'http') return say(res, 403, 'Use the https:// address')
  const file = path.match(/^\/files\/([\w.-]+)$/)
  if (file && ['GET', 'HEAD', 'PUT'].includes(req.method || '')) return passFile(req, res, file[1])
  if (path === '/mcp') {
    handleTools(req, res).catch((error) => {
      console.error(error)
      if (!res.headersSent) say(res, 500, 'The agent service hit a problem')
    })
    return
  }
  if (path === '/health') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{"ok":true}'); return }
  say(res, 404, 'Not found')
})

// Large songs can take a while on a slow connection.
server.requestTimeout = 60 * 60 * 1000

// This computer only. A tunnel has to be set up on purpose before anything outside can reach it.
server.listen(env.port, '127.0.0.1', () => console.log(`BSharp agent service on http://localhost:${env.port}/mcp`))
