import { describe, expect, it } from 'vitest'
import {
  appendSection,
  buildSection,
  parseHAProxyConfig,
  removeSection,
  replaceSection,
} from './haproxy-config'

const example = `# Example config for development.
global
    log stdout format raw local0
    maxconn 4096

defaults
    mode tcp
    timeout connect 5s

listen web
    bind :8080
    server app 127.0.0.1:3000
`

describe('parseHAProxyConfig', () => {
  it('parses global, defaults, and listen sections', () => {
    const sections = parseHAProxyConfig(example)

    expect(sections.map((section) => section.kind)).toEqual([
      'global',
      'defaults',
      'listen',
    ])
    expect(sections.map((section) => section.name)).toEqual([
      '',
      '',
      'web',
    ])
    expect(sections[0].start).toBe(1)
  })

  it('accepts indented section headers', () => {
    const config = `global
    maxconn 100

  listen indented
    bind :8081
`
    const sections = parseHAProxyConfig(config)

    expect(sections.map((section) => `${section.keyword} ${section.name}`)).toEqual([
      'global ',
      'listen indented',
    ])
    const withoutGlobal = removeSection(config, sections[0])
    expect(withoutGlobal).toContain('listen indented')
    expect(withoutGlobal).not.toContain('maxconn 100')
  })

  it('keeps indented proxy directives that share a section keyword', () => {
    const config = `resolvers dns
    nameserver ns1 1.1.1.1:53

defaults
    mode tcp
    resolvers dns
    timeout connect 5s

listen web
    bind :8080
`
    const sections = parseHAProxyConfig(config)

    expect(sections.map((section) => section.keyword)).toEqual([
      'resolvers',
      'defaults',
      'listen',
    ])
    expect(sections[1].content).toContain('resolvers dns')
  })

  it('leaves trailing blank lines and comments out of section ranges', () => {
    const config = `global
    maxconn 100

# Defaults block
defaults
    mode tcp

# Listener comment
listen web
    bind :8080
`
    const sections = parseHAProxyConfig(config)
    const defaults = sections.find((section) => section.keyword === 'defaults')
    expect(defaults).toBeDefined()
    expect(defaults?.content).not.toContain('# Listener comment')

    const withoutDefaults = removeSection(config, defaults!)
    expect(withoutDefaults).toContain('# Listener comment')
    expect(withoutDefaults).toContain('listen web')
    expect(withoutDefaults).not.toContain('mode tcp')

    const withoutGlobal = removeSection(config, sections[0])
    expect(withoutGlobal).toContain('# Defaults block')
    expect(withoutGlobal).toContain('defaults')
  })

  it('keeps section ids stable when earlier lines change', () => {
    const before = parseHAProxyConfig(example)
    const listener = before.find((section) => section.name === 'web')
    const global = before.find((section) => section.keyword === 'global')
    expect(listener).toBeDefined()
    expect(global).toBeDefined()

    const grown = replaceSection(
      example,
      global!,
      'global\n    maxconn 2048\n    nbproc 1',
    )
    const after = parseHAProxyConfig(grown).find(
      (section) => section.name === 'web',
    )
    expect(after?.id).toBe(listener?.id)
  })

  it('ignores comments-only and empty configs', () => {
    expect(parseHAProxyConfig('')).toEqual([])
    expect(parseHAProxyConfig('# only comments\n\n')).toEqual([])
  })

  it('parses CRLF headers', () => {
    const config =
      'global\r\n    maxconn 100\r\n\r\nlisten web\r\n    bind :8080\r\n'
    const sections = parseHAProxyConfig(config)

    expect(sections.map((section) => section.keyword)).toEqual([
      'global',
      'listen',
    ])
    expect(sections[1].name).toBe('web')
  })
})

describe('section transforms', () => {
  it('replaces content without touching later sections', () => {
    const sections = parseHAProxyConfig(example)
    const edited = replaceSection(
      example,
      sections[0],
      'global\n    maxconn 2048',
    )
    const after = parseHAProxyConfig(edited)

    expect(after.map((section) => section.kind)).toEqual([
      'global',
      'defaults',
      'listen',
    ])
    expect(after[0].content).toContain('maxconn 2048')
    expect(after[2].content).toContain('bind :8080')
  })

  it('builds and appends a listener', () => {
    const listener = buildSection({
      type: 'listen',
      name: 'api',
      bind: ':9090',
      server: '10.0.0.5:80',
    })
    const added = appendSection(example, listener)
    const sections = parseHAProxyConfig(added)

    expect(listener).toContain('listen api')
    expect(listener).toContain('bind :9090')
    expect(listener).toContain('server app 10.0.0.5:80')
    expect(sections.some((section) => section.name === 'api')).toBe(true)
  })

  it('builds a defaults block with shared timeouts', () => {
    const defaults = buildSection({ type: 'defaults', name: 'edge' })

    expect(defaults.startsWith('defaults edge')).toBe(true)
    expect(defaults).toContain('timeout client 1h')
    expect(defaults).toContain('timeout server 1h')
  })
})
