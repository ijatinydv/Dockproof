import { randomBytes } from 'node:crypto'
import type { RunClock } from '../runtime/run.ts'
import { createDeskSession, DeskError } from './session.ts'

const idleMs = 20 * 60_000
const capacity = 120
const commandLimit = 60

interface Visitor {
  desk: ReturnType<typeof createDeskSession>
  expires: number
  windowStart: number
  commands: number
}

export function createVisitors(clock: RunClock, secure: boolean, now = Date.now) {
  const name = secure ? '__Host-dockproof' : 'dockproof-local'
  const visitors = new Map<string, Visitor>()

  function sweep() {
    const time = now()
    for (const [id, visitor] of visitors) {
      if (visitor.expires <= time) visitors.delete(id)
    }
  }

  function access(header: string | undefined, bootstrap: boolean, command: boolean) {
    const value = header?.split(';').map(field => field.trim()).find(field => field.startsWith(name + '='))
    const id = value?.slice(name.length + 1)
    const time = now()
    let visitor = id ? visitors.get(id) : undefined
    if (!visitor || visitor.expires <= time) {
      if (!bootstrap) throw new DeskError(401, 'Session expired. Start a new audit.')
      sweep()
      if (visitors.size >= capacity) throw new DeskError(503, 'All desks are occupied. Please retry later.')
      const token = randomBytes(32).toString('base64url')
      visitor = { desk: createDeskSession(clock), expires: time + idleMs, windowStart: time, commands: 0 }
      visitors.set(token, visitor)
      const cookie = `${name}=${token}; Path=/; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`
      return { desk: visitor.desk, cookie }
    }
    if (command) {
      if (time - visitor.windowStart >= 60_000) {
        visitor.windowStart = time
        visitor.commands = 0
      }
      if (++visitor.commands > commandLimit) throw new DeskError(429, 'Command limit reached. Wait a minute and retry.')
    }
    visitor.expires = time + idleMs
    return { desk: visitor.desk }
  }

  return { access, sweep }
}
