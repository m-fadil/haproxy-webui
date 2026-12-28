import { describe, expect, it } from 'vitest'
import { analyzeBinds, parseBinds, serverTargets, sortBinds, type BindSort } from './binds'

const listen = (name: string, ...binds: string[]) =>
  [`listen ${name}`, ...binds.map((bind) => `    bind ${bind}`), ''].join('\n')

const levels = (content: string, saved = '', listeners = [] as Parameters<typeof analyzeBinds>[2]) =>
  analyzeBinds(content, saved, listeners).map((row) =>
    row.conflicts.map((conflict) => conflict.level),
  )

describe('parseBinds', () => {
  it('reads sections, lines, lists, ranges, and IPv6, and ignores comments', () => {
    const binds = parseBinds(
      '# bind :1\r\nfrontend web # x\r\n  bind :80,[::1]:0443 ssl\r\n  #bind :2\r\n  bind "*:8000-8010"#c\r\nlisten b\n  bind :::81 v6only',
    )
    expect(binds).toEqual([
      { section: 'web', line: 3, label: ':80', endpoint: { address: '0.0.0.0', from: 80, to: 80 }, servers: [] },
      { section: 'web', line: 3, label: '[::1]:0443', endpoint: { address: '::1', from: 443, to: 443, v6only: false }, servers: [] },
      { section: 'web', line: 5, label: '*:8000-8010', endpoint: { address: '0.0.0.0', from: 8000, to: 8010 }, servers: [] },
      { section: 'b', line: 7, label: ':::81', endpoint: { address: '::', from: 81, to: 81, v6only: true }, servers: [] },
    ])
  })

  it('lists binds it cannot compare without an endpoint', () => {
    const content = listen(
      'a', ':"$PORT"', '/run/a.sock', 'unix@/run/b.sock', 'quic4@:443',
      'web.example:80', ':80 interface eth0', 'fd@3',
    )
    const binds = parseBinds(`${content}.if defined(X)\n bind :80\n.endif\n bind :81\n`)
    expect(binds.map((bind) => bind.endpoint?.from)).toEqual([
      ...Array(8).fill(undefined), 81,
    ])
  })
})

describe('serverTargets', () => {
  const targets = (bind: string, ...servers: string[]) =>
    parseBinds(
      `${listen('a', bind)}${servers.map((server) => ` server s ${server} check\n`).join('')}listen b\n server s other:1\n`,
    ).map((row) => serverTargets(row).map(({ address }) => address))

  it('uses the server port, or maps it from the bind port', () => {
    expect(
      targets(':8000', 'app:80', 'app', 'app:', 'app:+10', 'app:-10', 'ipv4@app:80', '::1:80', '[::1]'),
    ).toEqual([[
      'app:80', 'app:8000', 'app:8000', 'app:8010', 'app:7990', 'app:80', '[::1]:80', '[::1]:8000',
    ]])
  })

  it('resolves mapped ports separately for each bind of a section', () => {
    expect(targets(':11434,:5959', 'app')).toEqual([['app:11434'], ['app:5959']])
  })

  it('has no address for sockets, env vars, client addresses, and unknown ports', () => {
    expect(
      targets(':8000', '/run/a.sock', 'unix@/run/a.sock', '"$APP:80"', '0.0.0.0:80', '*', 'app:-9000'),
    ).toEqual([Array(6).fill(null)])
    expect(targets('/run/b.sock', 'app', 'app:80')).toEqual([[null, 'app:80']])
  })
})

describe('analyzeBinds conflicts', () => {
  it('flags the same port in two sections as an error', () => {
    expect(levels(listen('a', ':8080') + listen('b', '*:8080'))).toEqual([['error'], ['error']])
    expect(levels(listen('a', ':8000-8010') + listen('b', ':8005'))).toEqual([['error'], ['error']])
  })

  it('only warns for wildcard overlap and repeats in one section', () => {
    expect(levels(listen('a', ':8080') + listen('b', '127.0.0.1:8080'))).toEqual([['warning'], ['warning']])
    expect(levels(listen('a', ':8080') + listen('b', ':::8080'))).toEqual([['warning'], ['warning']])
    expect(levels(listen('a', ':8080', ':8080'))).toEqual([['warning'], ['warning']])
  })

  it('accepts binds that do not collide', () => {
    expect(levels(listen('a', ':8080', ':8081') + listen('b', ':::8080 v6only'))).toEqual([[], [], []])
    expect(levels(listen('a', '10.0.0.1:80') + listen('b', '10.0.0.2:80'))).toEqual([[], []])
  })

  it('flags ports held by other processes but not by the running HAProxy', () => {
    const listeners = [
      { address: '::', port: 9000, uid: 1000 },
      { address: '0.0.0.0', port: 8080, uid: 99 },
    ]
    const saved = listen('a', ':8080')
    expect(levels(listen('a', ':8080', ':9000'), saved, listeners)).toEqual([[], ['error']])
    expect(levels(listen('a', '127.0.0.1:8080'), saved, listeners)).toEqual([[]])
  })
})

describe('sortBinds', () => {
  it('orders by port, name, and status, and keeps config order for ties', () => {
    const saved =
      listen('app-10', ':9000', '/run/a.sock') + listen('app-2', ':443', ':80') + listen('Zed', ':8080')
    const listeners = [443, 9000].map((port) => ({ address: '0.0.0.0', port, uid: 99 }))
    const rows = analyzeBinds(`${saved}${listen('b', ':443', ':81')}`, saved, listeners)
    const order = (sort: BindSort) => sortBinds(rows, sort).map(({ label }) => label)
    const config = [':9000', '/run/a.sock', ':443', ':80', ':8080', ':443', ':81']

    expect(order('port')).toEqual([':80', ':81', ':443', ':443', ':8080', ':9000', '/run/a.sock'])
    expect(order('name')).toEqual([':443', ':80', ':9000', '/run/a.sock', ':443', ':81', ':8080'])
    expect(order('status')).toEqual([':443', ':443', ':80', ':8080', ':81', '/run/a.sock', ':9000'])
    expect(order('config')).toEqual(config)
  })
})

describe('analyzeBinds status', () => {
  it('compares the editor, the saved file, and listening sockets', () => {
    const saved = listen('a', ':80', ':81', ':90-91', '/run/a.sock')
    const listeners = [80, 90].map((port) => ({ address: '0.0.0.0', port, uid: 99 }))
    const statuses = (sockets: typeof listeners | null) =>
      analyzeBinds(saved + listen('b', ':82'), saved, sockets).map((row) => row.status)

    expect(statuses(listeners)).toEqual([
      'listening', 'not listening', 'not listening', 'not checked', 'not applied',
    ])
    expect(statuses(null)).toEqual([
      'not checked', 'not checked', 'not checked', 'not checked', 'not applied',
    ])
  })
})
