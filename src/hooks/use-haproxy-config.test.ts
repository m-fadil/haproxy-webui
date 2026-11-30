// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useHAProxyConfig } from './use-haproxy-config'

const configPayload = {
  configPath: '/tmp/haproxy.cfg',
  binary: 'haproxy',
  socket: '/tmp/master.sock',
  backupDir: '/tmp/backups',
  configExists: true,
  binaryExists: true,
  socketExists: true,
  content: 'global\n    maxconn 100\n',
  mtime: null,
}

function jsonResponse(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
  } as Response
}

let handlers: Record<string, () => Response>

beforeEach(() => {
  handlers = {
    '/api/config': () => jsonResponse(200, configPayload),
  }
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const handler = handlers[String(input)]
      if (!handler) throw new Error(`unexpected fetch: ${String(input)}`)
      return handler()
    }),
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('useHAProxyConfig', () => {
  it('shows reload output from a 502 payload', async () => {
    handlers['/api/reload'] = () =>
      jsonResponse(502, {
        error: 'HAProxy reload failed.',
        reload: { ok: false, output: 'cannot connect to master socket' },
      })

    const { result } = renderHook(() => useHAProxyConfig())
    await waitFor(() => expect(result.current.busy).toBeNull())

    await act(async () => {
      await result.current.reload()
    })

    expect(result.current.reloadResult?.output).toBe(
      'cannot connect to master socket',
    )
    expect(result.current.status?.kind).toBe('error')
    expect(result.current.status?.text).toBe('HAProxy reload failed.')
  })

  it('keeps the new config marked as saved when rollback did not run', async () => {
    handlers['/api/apply'] = () =>
      jsonResponse(502, {
        error: 'Reload failed; the new config remains on disk.',
        validation: { ok: true, output: '' },
        reload: { ok: false, output: 'reload failed' },
        rolledBack: false,
        rollbackReload: { ok: false, output: 'rollback reload failed' },
      })

    const { result } = renderHook(() => useHAProxyConfig())
    await waitFor(() => expect(result.current.busy).toBeNull())

    act(() => {
      result.current.setContent('new\n')
    })
    expect(result.current.dirty).toBe(true)

    await act(async () => {
      await result.current.apply()
    })

    expect(result.current.rollbackReload?.output).toBe('rollback reload failed')
    expect(result.current.status?.kind).toBe('error')
    expect(result.current.dirty).toBe(false)
    expect(result.current.meta?.configExists).toBe(true)
  })
})
