import { describe, expect, it } from 'vitest'
import { analyzeBinds, parseBinds } from './binds'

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
      { section: 'web', line: 3, label: ':80', endpoint: { address: '0.0.0.0', from: 80, to: 80 } },
      { section: 'web', line: 3, label: '[::1]:0443', endpoint: { address: '::1', from: 443, to: 443, v6only: false } },
      { section: 'web', line: 5, label: '*:8000-8010', endpoint: { address: '0.0.0.0', from: 8000, to: 8010 } },
      { section: 'b', line: 7, label: ':::81', endpoint: { address: '::', from: 81, to: 81, v6only: true } },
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
