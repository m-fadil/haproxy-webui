import type {
  ApiErrorPayload,
  ApplyResponse,
  Backup,
  ConfigResponse,
  ConnectionTest,
  NetworkInfo,
  ReloadResponse,
  ValidationResponse,
} from '@/types/haproxy'

export const authRequiredEvent = 'webui:auth-required'

export type AuthStatus = {
  setupRequired: boolean
  authenticated: boolean
}

export class ApiError extends Error {
  status: number
  payload: ApiErrorPayload | null

  constructor(message: string, status: number, payload: ApiErrorPayload | null) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.payload = payload
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const hasBody = init?.body !== undefined
  const response = await fetch(url, {
    ...init,
    headers: {
      accept: 'application/json',
      ...(hasBody ? { 'content-type': 'application/json' } : {}),
      ...init?.headers,
    },
  })

  const text = await response.text()
  let payload: unknown = null
  if (text) {
    try {
      payload = JSON.parse(text)
    } catch {
      payload = { error: text }
    }
  }

  if (!response.ok) {
    if (
      (response.status === 401 && url !== '/api/auth') ||
      (response.status === 409 && (url === '/api/auth' || url === '/api/auth/setup'))
    ) {
      window.dispatchEvent(new Event(authRequiredEvent))
    }
    const errorPayload =
      payload && typeof payload === 'object'
        ? (payload as ApiErrorPayload)
        : null
    throw new ApiError(
      errorPayload?.error || `HTTP ${response.status}`,
      response.status,
      errorPayload,
    )
  }

  return payload as T
}

export function getAuthStatus() {
  return request<AuthStatus>('/api/auth')
}

export function submitPassword(password: string) {
  return request<null>('/api/auth', {
    method: 'POST',
    body: JSON.stringify({ password }),
  })
}

export function setupPassword(password: string, confirmPassword: string) {
  return request<null>('/api/auth/setup', {
    method: 'POST',
    body: JSON.stringify({ password, confirmPassword }),
  })
}

export function changePassword(currentPassword: string, password: string, confirmPassword: string) {
  return request<null>('/api/auth/password', {
    method: 'POST',
    body: JSON.stringify({ currentPassword, password, confirmPassword }),
  })
}

export function getConfig() {
  return request<ConfigResponse>('/api/config')
}

export function getNetworkInfo() {
  return request<NetworkInfo>('/api/network')
}

export function getBackups() {
  return request<Backup[]>('/api/backups')
}

export function getBackup(name: string) {
  return request<{ content: string }>(`/api/backups/${encodeURIComponent(name)}`)
}

export async function deleteBackup(name: string) {
  try {
    await request<null>(`/api/backups/${encodeURIComponent(name)}`, { method: 'DELETE' })
  } catch (error) {
    // Already gone, for example deleted in another tab.
    if (!(error instanceof ApiError && error.status === 404)) throw error
  }
}

export function testConnection(address: string) {
  return request<ConnectionTest>('/api/test-connection', {
    method: 'POST',
    body: JSON.stringify({ address }),
  })
}

export function validateConfig(content: string) {
  return request<ValidationResponse>('/api/validate', {
    method: 'POST',
    body: JSON.stringify({ content }),
  })
}

export function applyConfig(content: string, baseRevision: string) {
  return request<ApplyResponse>('/api/apply', {
    method: 'POST',
    body: JSON.stringify({ content, baseRevision }),
  })
}

export function reloadHaproxy() {
  return request<ReloadResponse>('/api/reload', { method: 'POST' })
}
