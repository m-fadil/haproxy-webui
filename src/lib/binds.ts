import type { Listener } from '@/types/haproxy'

export type Bind = {
  section: string
  line: number
  label: string
  // Null when the endpoint cannot be compared: env vars, hostnames, UNIX
  // sockets, QUIC/UDP, .if blocks, and interface or namespace binds.
  endpoint: Endpoint | null
  // Address words of the server lines in the same section.
  servers: string[]
}

// Address is null when the server has no TCP address to connect to.
export type ServerTarget = { label: string; address: string | null }

export type BindStatus =
  | 'listening'
  | 'not listening'
  | 'not applied'
  | 'not checked'

export type BindConflict = { level: 'error' | 'warning'; text: string }

export type BindRow = Bind & { status: BindStatus; conflicts: BindConflict[] }

export type BindSort = 'config' | 'port' | 'name' | 'status'

type Endpoint = { address: string; from: number; to: number; v6only?: boolean }

const sectionPattern =
  /^(global|defaults|listen|frontend|backend|peers|resolvers|userlist|mailers|cache|program|http-errors|ring|log-forward|log-profile|fcgi-app|crt-store|traces|acme)$/

// Splits a line the way HAProxy does: quotes, backslash escapes, # comments.
function words(line: string): string[] {
  const pattern = /\s*((?:\\.|"(?:\\.|[^"\\])*"|'[^']*'|[^\s#"'\\])+)/y
  const result: string[] = []
  for (let match = pattern.exec(line); match; match = pattern.exec(line)) {
    result.push(match[1].replace(/\\(.)|["']/g, '$1'))
  }
  return result
}

function parseEndpoint(value: string, v6only: boolean): Endpoint | null {
  const match = /^(?:(ipv4|ipv6|tcp|tcp4|tcp6)@)?(.*):(\d+)(?:-(\d+))?$/.exec(value)
  if (!match) return null
  const [, family, host, first, last] = match
  const from = Number(first)
  const to = Number(last ?? first)

  if (host === '' || host === '*') {
    return family?.endsWith('6')
      ? { address: '::', from, to, v6only }
      : { address: '0.0.0.0', from, to }
  }
  if (/^\d+(\.\d+){3}$/.test(host)) return { address: host, from, to }
  try {
    // The URL parser canonicalizes IPv6 the same way the backend prints it.
    const { hostname } = new URL(`http://[${host.replace(/^\[|\]$/g, '')}]/`)
    return { address: hostname.slice(1, -1), from, to, v6only }
  } catch {
    return null
  }
}

export function parseBinds(content: string): Bind[] {
  const binds: Bind[] = []
  let section = ''
  let servers: string[] = []
  let conditional = 0

  content.split(/\r\n?|\n/).forEach((text, index) => {
    const [keyword, ...args] = words(text)
    if (keyword === '.if') conditional++
    else if (keyword === '.endif') conditional--
    else if (sectionPattern.test(keyword)) {
      section = args[0] ?? keyword
      servers = []
    } else if (keyword === 'server' && args[1]) servers.push(args[1])
    else if (keyword === 'bind' && args[0]) {
      const comparable =
        conditional === 0 &&
        !args.includes('interface') &&
        !args.includes('namespace')
      for (const label of args[0].split(',')) {
        binds.push({
          section,
          line: index + 1,
          label,
          endpoint: comparable
            ? parseEndpoint(label, args.includes('v6only'))
            : null,
          servers,
        })
      }
    }
  })
  return binds
}

export function serverTargets({ servers, endpoint }: Bind): ServerTarget[] {
  return servers.map((label) => ({
    label,
    address: dialAddress(label, endpoint?.from),
  }))
}

// A missing, zero, or +/- port is relative to the port the client connected to.
// For a bind range that is its first port.
function dialAddress(value: string, bindPort?: number): string | null {
  const match =
    /^(?:(?:ipv4|ipv6|tcp|tcp4|tcp6)@)?([^@/$]+?)(?::([+-]?)(\d*))?$/.exec(value)
  if (!match) return null
  const [, rawHost, sign = '', digits = ''] = match
  const host = rawHost.replace(/^\[|\]$/g, '')
  // HAProxy connects to the client's destination address for these.
  if (host === '*' || host === '0.0.0.0' || host === '::') return null

  const number = Number(digits)
  let port = number
  if (sign || number === 0) {
    if (bindPort === undefined) return null
    port = bindPort + (sign === '-' ? -number : number)
  }
  if (port < 1 || port > 65535) return null
  return host.includes(':') ? `[${host}]:${port}` : `${host}:${port}`
}

function covers(wide: Endpoint, narrow: Endpoint) {
  if (wide.address === '0.0.0.0') return !narrow.address.includes(':')
  // An IPv6 wildcard also accepts IPv4 on Linux unless it is v6only.
  return (
    wide.address === '::' && (narrow.address.includes(':') || !wide.v6only)
  )
}

function compare(a: Endpoint, b: Endpoint): 'same' | 'overlap' | null {
  if (a.from > b.to || b.from > a.to) return null
  if (a.address === b.address) return 'same'
  return covers(a, b) || covers(b, a) ? 'overlap' : null
}

const statusOrder: BindStatus[] = [
  'not listening',
  'not applied',
  'not checked',
  'listening',
]

// Returns binds in display order; ties keep their config order.
export function sortBinds(binds: BindRow[], sort: BindSort): BindRow[] {
  // Binds without a known port go last.
  const port = ({ endpoint }: BindRow) => endpoint?.from ?? 65536
  // Conflicts first, then binds that are not listening.
  const severity = ({ conflicts, status }: BindRow) =>
    conflicts.some(({ level }) => level === 'error')
      ? -1
      : statusOrder.indexOf(status)

  switch (sort) {
    case 'config':
      return binds
    case 'port':
      return binds.toSorted((a, b) => port(a) - port(b))
    case 'name':
      return binds.toSorted((a, b) =>
        a.section.localeCompare(b.section, undefined, { numeric: true }),
      )
    case 'status':
      return binds.toSorted((a, b) => severity(a) - severity(b))
  }
}

const bindKey = ({ section, label }: Bind) => `${section}\n${label}`

// shortcut: compares every pair of binds on each edit, index by port if configs reach thousands of binds.
export function analyzeBinds(
  content: string,
  saved: string,
  listeners: Listener[] | null,
): BindRow[] {
  const binds = parseBinds(content)
  const savedBinds = parseBinds(saved)
  const savedKeys = new Set(savedBinds.map(bindKey))
  const sockets = (listeners ?? []).map(({ address, port, uid }) => ({
    address,
    from: port,
    to: port,
    uid,
  }))
  // HAProxy itself holds the ports of the saved config; the rest are foreign.
  const foreign = sockets.filter(
    (socket) =>
      !savedBinds.some(
        ({ endpoint }) => endpoint && compare(endpoint, socket),
      ),
  )

  return binds.map((bind) => {
    const { endpoint } = bind
    const conflicts: BindConflict[] = []

    if (endpoint) {
      for (const other of binds) {
        if (other === bind || !other.endpoint) continue
        const match = compare(endpoint, other.endpoint)
        if (!match) continue
        const where = `${other.label} in ${other.section} (line ${other.line})`
        if (match === 'overlap') {
          conflicts.push({
            level: 'warning',
            text: `Overlaps ${where}; the more specific address wins.`,
          })
        } else if (other.section === bind.section) {
          conflicts.push({ level: 'warning', text: `Repeats ${where}.` })
        } else {
          conflicts.push({
            level: 'error',
            text: `Same address and port as ${where}; connections are split between both.`,
          })
        }
      }
      for (const socket of foreign) {
        if (!compare(endpoint, socket)) continue
        conflicts.push({
          level: 'error',
          text: `Port ${socket.from} is already used by another process (UID ${socket.uid}).`,
        })
      }
    }

    return { ...bind, status: bindStatus(), conflicts }

    function bindStatus(): BindStatus {
      if (!savedKeys.has(bindKey(bind))) return 'not applied'
      if (!endpoint || !listeners) return 'not checked'
      const ports = new Set(
        sockets
          .filter((socket) => compare(endpoint, socket) === 'same')
          .map((socket) => socket.from),
      )
      return ports.size === endpoint.to - endpoint.from + 1
        ? 'listening'
        : 'not listening'
    }
  })
}
