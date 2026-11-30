export type HealthResponse = {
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
  rolledBack?: boolean
  rollbackReload?: ReloadResponse
  rollbackError?: string
}

export type ApiErrorPayload = {
  error?: string
  validation?: ValidationResponse
  reload?: ReloadResponse
  rollbackReload?: ReloadResponse
  rollbackError?: string
  backup?: string | null
  rolledBack?: boolean
}

export type BusyState = 'load' | 'validate' | 'apply' | 'reload' | null

export type StatusMessage = {
  kind: 'info' | 'success' | 'error'
  text: string
}
