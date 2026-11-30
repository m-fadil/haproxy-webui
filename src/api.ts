type HealthResponse = {
  configPath: string
  binary: string
  socket: string
  backupDir: string
  configExists: boolean
  binaryExists: boolean
  socketExists: boolean
}

export type ConfigResponse = HealthResponse & {
  content: string
  mtime: string | null
}

export type ValidationResponse = {
  ok: boolean
  output: string
}

export type ReloadResponse = {
  ok: boolean
  output: string
}

export type ApplyResponse = {
  ok: boolean
  validation: ValidationResponse
  reload: ReloadResponse
  backup: string | null
  configPath: string
}

export type ApiErrorPayload = {
  error?: string
  validation?: ValidationResponse
  reload?: ReloadResponse
  rollbackReload?: ReloadResponse
  backup?: string | null
  rolledBack?: boolean
}

export class ApiError extends Error {
  payload: ApiErrorPayload | null

  constructor(message: string, payload: ApiErrorPayload | null) {
    super(message)
    this.name = 'ApiError'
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
    const errorPayload =
      payload && typeof payload === 'object'
        ? (payload as ApiErrorPayload)
        : null
    throw new ApiError(
      errorPayload?.error || `HTTP ${response.status}`,
      errorPayload,
    )
  }

  return payload as T
}

export function getConfig() {
  return request<ConfigResponse>('/api/config')
}

export function validateConfig(content: string) {
  return request<ValidationResponse>('/api/validate', {
    method: 'POST',
    body: JSON.stringify({ content }),
  })
}

export function applyConfig(content: string) {
  return request<ApplyResponse>('/api/apply', {
    method: 'POST',
    body: JSON.stringify({ content }),
  })
}

export function reloadHaproxy() {
  return request<ReloadResponse>('/api/reload', { method: 'POST' })
}
