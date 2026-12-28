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
  revision: string
}

export type Backup = {
  name: string
  createdAt: string
}

export type ConnectionTest = {
  ok: boolean
  durationMs: number
  error?: string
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
  revision: string
  configPath: string
  rolledBack?: boolean
  rollbackReload?: ReloadResponse
  rollbackError?: string
}

export type NetworkAddress = {
  interface: string
  address: string
  family: 'IPv4' | 'IPv6'
  tailscale: boolean
}

export type Listener = {
  address: string
  port: number
  uid: number
}

export type NetworkInfo = {
  hostname: string
  fqdn?: string
  tailnet?: string
  addresses: NetworkAddress[]
  listeners: Listener[] | null
}

export type ApiErrorPayload = {
  error?: string
  validation?: ValidationResponse
  reload?: ReloadResponse
  rollbackReload?: ReloadResponse
  rollbackError?: string
  backup?: string | null
  revision?: string
  rolledBack?: boolean
}

export type BusyState = 'load' | 'validate' | 'apply' | 'reload' | null

export type StatusMessage = {
  kind: 'info' | 'success' | 'error'
  text: string
}
