import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, reloadHaproxy } from './haproxy'

function stubFetch(status: number, body: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
    ),
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('reloadHaproxy', () => {
  it('returns the reload result on success', async () => {
    stubFetch(200, { ok: true, output: 'Success=1' })

    await expect(reloadHaproxy()).resolves.toEqual({
      ok: true,
      output: 'Success=1',
    })
  })

  it('keeps the reload output from a 502 error payload', async () => {
    stubFetch(502, {
      error: 'HAProxy reload failed.',
      reload: { ok: false, output: 'cannot connect to master socket' },
    })

    try {
      await reloadHaproxy()
      expect.unreachable('reloadHaproxy should reject')
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError)
      const apiError = error as ApiError
      expect(apiError.message).toBe('HAProxy reload failed.')
      expect(apiError.payload?.reload?.output).toBe(
        'cannot connect to master socket',
      )
    }
  })
})
