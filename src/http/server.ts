import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import { setTimeout as wait } from 'node:timers/promises'
import type { RunClock } from '../runtime/run.ts'
import { createVisitors } from './visitors.ts'
import { DeskError } from './session.ts'

const loopback = '127.0.0.1'
const maxBodyBytes = 4096
const webFiles = new Map<string, readonly [string, string]>([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/desk.css', ['desk.css', 'text/css; charset=utf-8']],
  ['/network.js', ['network.js', 'text/javascript; charset=utf-8']],
  ['/desk.js', ['desk.js', 'text/javascript; charset=utf-8']],
] as const)
const deskClock: RunClock = { pause: (_step, signal) => wait(450, undefined, { signal }) }

function sendJson(response: ServerResponse, status: number, value: unknown): void {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(value))
}

async function readCommand(request: IncomingMessage): Promise<Record<string, unknown>> {
  if (Number(request.headers['content-length']) > maxBodyBytes) {
    request.resume()
    throw new DeskError(400, 'Command body is too large.')
  }
  let size = 0
  const chunks: Buffer[] = []
  for await (const data of request.iterator({ destroyOnReturn: false })) {
    const chunk: Buffer = data
    size += chunk.length
    if (size > maxBodyBytes) {
      request.resume()
      throw new DeskError(400, 'Command body is too large.')
    }
    chunks.push(chunk)
  }
  if (size === 0) return {}
  if (request.headers['content-type']?.split(';')[0]?.trim().toLowerCase() !== 'application/json') {
    throw new DeskError(400, 'Use an application/json command body.')
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new DeskError(400, 'Invalid JSON command.')
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new DeskError(400, 'Expected a JSON command object.')
  }
  return parsed as Record<string, unknown>
}

function readCursor(url: URL): number {
  const values = url.searchParams.getAll('after')
  if (url.searchParams.size === 0) return 0
  const cursor = values[0]
  if (url.searchParams.size !== 1 || cursor === undefined || !/^\d+$/.test(cursor)
    || !Number.isSafeInteger(Number(cursor))) throw new DeskError(400, 'Invalid event cursor.')
  return Number(cursor)
}

export function createDeskServer(clock: RunClock = deskClock, externalUrl?: string): Server {
  const publicUrl = externalUrl === undefined ? undefined : new URL(externalUrl)
  if (publicUrl && (publicUrl.protocol !== 'https:' || publicUrl.username || publicUrl.password
    || publicUrl.pathname !== '/' || publicUrl.search || publicUrl.hash)) {
    throw new Error('Public deployment requires an HTTPS origin without a path or credentials.')
  }
  const visitors = createVisitors(clock, Boolean(publicUrl))
  const server = createServer({ requestTimeout: 15_000, headersTimeout: 10_000 }, async (request, response) => {
    response.setHeader('Cache-Control', 'no-store')
    response.setHeader('Referrer-Policy', 'no-referrer')
    response.setHeader('X-Content-Type-Options', 'nosniff')
    response.setHeader('Content-Security-Policy',
      "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'")
    try {
      if (request.method === 'GET' && request.url === '/healthz') return sendJson(response, 200, { status: 'ok' })
      const host = publicUrl?.host ?? `${loopback}:${request.socket.localPort}`
      const origin = publicUrl?.origin ?? `http://${host}`
      if (request.headers.host !== host) throw new DeskError(403, 'Use the configured desk address.')
      const target = request.url ?? ''
      if (!target.startsWith('/') || target.startsWith('//') || target.includes('\\')) {
        throw new DeskError(400, 'Invalid request path.')
      }
      const url = new URL(target, origin)
      const { pathname } = url
      const runId = /^\/api\/runs\/([^/]+)$/.exec(pathname)?.[1]
      const stopId = /^\/api\/runs\/([^/]+)\/stop$/.exec(pathname)?.[1]
      const followId = /^\/api\/runs\/([^/]+)\/follow-up$/.exec(pathname)?.[1]
      const replayId = /^\/api\/runs\/([^/]+)\/replay$/.exec(pathname)?.[1]

      const file = webFiles.get(pathname)
      if (request.method === 'GET' && file) {
        const [name, contentType] = file
        const bytes = await readFile(new URL(`../../web/${name}`, import.meta.url))
        response.writeHead(200, { 'Content-Type': contentType }).end(bytes)
        return
      }
      if (!pathname.startsWith('/api/')) throw new DeskError(404, 'Route not found.')
      const write = request.method === 'POST'
      if ((write && request.headers.origin !== origin) || request.headers['sec-fetch-site'] === 'cross-site') {
        throw new DeskError(403, 'Use a same-origin desk command.')
      }
      const bootstrap = request.method === 'GET' && pathname === '/api/profiles'
      const { desk, cookie } = visitors.access(request.headers.cookie, bootstrap, write && !stopId)
      if (cookie) response.setHeader('Set-Cookie', cookie)
      if (request.method === 'GET') {
        if (pathname === '/api/profiles') return sendJson(response, 200, desk.inspect())
        if (runId !== undefined) return sendJson(response, 200, desk.poll(runId, readCursor(url)))
      }

      if (write) {
        if (pathname === '/api/trials') return sendJson(response, 202, desk.trial(await readCommand(request)))
        if (pathname === '/api/runs') {
          const command = await readCommand(request)
          if (Object.keys(command).some(key => key !== 'scenario' && key !== 'invoiceId')
            || typeof command.scenario !== 'string'
            || (command.invoiceId !== undefined && typeof command.invoiceId !== 'string')) {
            throw new DeskError(400, 'Supply one scenario key.')
          }
          return sendJson(response, 202, desk.start(command.scenario, command.invoiceId))
        }
        if (pathname === '/api/reset' || stopId !== undefined || replayId !== undefined || followId !== undefined) {
          if (Object.keys(await readCommand(request)).length !== 0) {
            throw new DeskError(400, 'This command takes no fields.')
          }
          if (followId !== undefined) return sendJson(response, 202, desk.followUp(followId))
          if (replayId !== undefined) return sendJson(response, 202, desk.replay(replayId))
          return sendJson(response, 200, stopId === undefined ? desk.reset() : desk.stop(stopId))
        }
      }
      throw new DeskError(404, 'Route not found.')
    } catch (error: unknown) {
      if (error instanceof DeskError) return sendJson(response, error.status, { error: error.message })
      if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') return sendJson(response, 404, { error: 'Page not found.' })
      sendJson(response, 500, { error: 'The desk could not complete the request.' })
    }
  })
  const sweep = setInterval(visitors.sweep, 60_000).unref()
  server.once('close', () => clearInterval(sweep))
  return server
}

if (import.meta.main) {
  const externalUrl = process.env.DOCKPROOF_ORIGIN ?? process.env.RENDER_EXTERNAL_URL
  if (process.env.RENDER && !externalUrl) throw new Error('Render service requires RENDER_EXTERNAL_URL.')
  const bind = externalUrl ? '0.0.0.0' : loopback
  const port = Number(externalUrl ? process.env.PORT ?? 10000 : process.env.DOCKPROOF_PORT ?? 3030)
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Invalid DOCKPROOF_PORT.')
  const server = createDeskServer(deskClock, externalUrl)
  server.on('error', (error: Error) => {
    console.error(error.message)
    process.exitCode = 1
  })
  server.listen(port, bind, () => {
    const address = server.address()
    if (address !== null && typeof address !== 'string') console.log('Dockproof desk at', externalUrl ?? `http://${loopback}:${address.port}/`)
  })
}
