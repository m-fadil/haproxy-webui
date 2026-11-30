import { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  FileCode2Icon,
  PlayIcon,
  RefreshCwIcon,
  SaveIcon,
  ShieldCheckIcon,
  XCircleIcon,
} from 'lucide-react'
import {
  ApiError,
  applyConfig,
  getConfig,
  reloadHaproxy,
  validateConfig,
} from '@/api'
import type {
  ApplyResponse,
  ConfigResponse,
  ReloadResponse,
  ValidationResponse,
} from '@/api'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'

type Busy = 'load' | 'validate' | 'apply' | 'reload' | null
type Status = { kind: 'info' | 'success' | 'error'; text: string }

function errorText(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

function StatusAlert({ status }: { status: Status }) {
  const error = status.kind === 'error'
  const Icon = error
    ? XCircleIcon
    : status.kind === 'success'
      ? CheckCircle2Icon
      : AlertTriangleIcon

  return (
    <Alert variant={error ? 'destructive' : 'default'}>
      <Icon />
      <AlertTitle>
        {error ? 'Gagal' : status.kind === 'success' ? 'Berhasil' : 'Info'}
      </AlertTitle>
      <AlertDescription>{status.text}</AlertDescription>
    </Alert>
  )
}

function OutputCard({
  title,
  value,
}: {
  title: string
  value: ValidationResponse | ReloadResponse | null
}) {
  if (!value) return null

  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardAction>
          <Badge variant={value.ok ? 'secondary' : 'destructive'}>
            {value.ok ? 'OK' : 'Gagal'}
          </Badge>
        </CardAction>
      </CardHeader>
      <CardContent>
        <ScrollArea className="max-h-40 rounded-lg border bg-muted/40">
          <pre className="p-3 font-mono text-xs whitespace-pre-wrap break-words">
            {value.output || 'Tidak ada output.'}
          </pre>
        </ScrollArea>
      </CardContent>
    </Card>
  )
}

function MetaRow({
  label,
  value,
  exists,
  existsLabel,
  missingLabel,
}: {
  label: string
  value: string
  exists: boolean
  existsLabel: string
  missingLabel: string
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">{label}</span>
        <Badge variant={exists ? 'secondary' : 'destructive'}>
          {exists ? existsLabel : missingLabel}
        </Badge>
      </div>
      <code className="truncate text-xs" title={value}>
        {value}
      </code>
    </div>
  )
}

function App() {
  const [content, setContent] = useState('')
  const [saved, setSaved] = useState('')
  const [meta, setMeta] = useState<ConfigResponse | null>(null)
  const [busy, setBusy] = useState<Busy>('load')
  const [status, setStatus] = useState<Status | null>(null)
  const [validation, setValidation] = useState<ValidationResponse | null>(null)
  const [reloadResult, setReloadResult] = useState<ReloadResponse | null>(null)
  const [backup, setBackup] = useState<string | null>(null)

  const loadConfig = useCallback(async () => {
    try {
      const data = await getConfig()
      setMeta(data)
      setContent(data.content)
      setSaved(data.content)
      setValidation(null)
      setReloadResult(null)
      setBackup(null)
      setStatus({
        kind: 'info',
        text: data.configExists
          ? 'Config dimuat dari disk.'
          : 'File config belum ada. Tulis config lalu terapkan.',
      })
    } catch (error) {
      setStatus({ kind: 'error', text: errorText(error) })
    } finally {
      setBusy(null)
    }
  }, [])

  async function handleLoad() {
    setBusy('load')
    await loadConfig()
  }

  useEffect(() => {
    // State updates happen after the awaited request, not synchronously.
    // oxlint-disable-next-line react/set-state-in-effect
    void loadConfig()
  }, [loadConfig])

  async function handleValidate() {
    setBusy('validate')
    setValidation(null)
    try {
      const result = await validateConfig(content)
      setValidation(result)
      setStatus({
        kind: result.ok ? 'success' : 'error',
        text: result.ok ? 'Config valid.' : 'Config tidak valid.',
      })
    } catch (error) {
      setStatus({ kind: 'error', text: errorText(error) })
    } finally {
      setBusy(null)
    }
  }

  async function handleApply() {
    setBusy('apply')
    setValidation(null)
    setBackup(null)
    try {
      const result: ApplyResponse = await applyConfig(content)
      setSaved(content)
      setMeta((current) =>
        current ? { ...current, configExists: true } : current,
      )
      setValidation(result.validation)
      setReloadResult(result.reload)
      setBackup(result.backup)
      setStatus({
        kind: 'success',
        text: 'Config diterapkan dan HAProxy berhasil reload.',
      })
    } catch (error) {
      if (error instanceof ApiError && error.payload) {
        if (error.payload.validation) setValidation(error.payload.validation)
        if (error.payload.reload) setReloadResult(error.payload.reload)
        if (error.payload.backup !== undefined) setBackup(error.payload.backup)
      }
      setStatus({ kind: 'error', text: errorText(error) })
    } finally {
      setBusy(null)
    }
  }

  async function handleReload() {
    setBusy('reload')
    try {
      const result = await reloadHaproxy()
      setReloadResult(result)
      setStatus({
        kind: result.ok ? 'success' : 'error',
        text: result.ok ? 'HAProxy reload berhasil.' : 'HAProxy reload gagal.',
      })
    } catch (error) {
      if (error instanceof ApiError && error.payload?.reload) {
        setReloadResult(error.payload.reload)
      }
      setStatus({ kind: 'error', text: errorText(error) })
    } finally {
      setBusy(null)
    }
  }

  const dirty = content !== saved

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="border-b border-border/60">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <FileCode2Icon className="size-4" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-semibold">HAProxy WebUI</h1>
              <p className="truncate text-xs text-muted-foreground">
                Kelola haproxy.cfg langsung dari browser.
              </p>
            </div>
          </div>
          <Badge variant={dirty ? 'outline' : 'secondary'}>
            {dirty ? 'Belum diterapkan' : 'Tersimpan'}
          </Badge>
        </div>
      </header>

      <main className="mx-auto grid max-w-7xl gap-4 px-4 py-4 lg:grid-cols-[minmax(18rem,22rem)_minmax(0,1fr)]">
        <aside className="flex min-w-0 flex-col gap-4">
          <Card size="sm">
            <CardHeader>
              <CardTitle>Status</CardTitle>
              <CardDescription>
                File dan proses yang dipakai backend.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <MetaRow
                label="Config"
                value={meta?.configPath ?? 'Memuat...'}
                exists={meta?.configExists ?? false}
                existsLabel="ada"
                missingLabel="belum ada"
              />
              <Separator />
              <MetaRow
                label="Binary"
                value={meta?.binary ?? 'Memuat...'}
                exists={meta?.binaryExists ?? false}
                existsLabel="tersedia"
                missingLabel="tidak ditemukan"
              />
              <Separator />
              <MetaRow
                label="Socket"
                value={meta?.socket ?? 'Memuat...'}
                exists={meta?.socketExists ?? false}
                existsLabel="tersedia"
                missingLabel="tidak ditemukan"
              />
            </CardContent>
          </Card>

          <Card size="sm">
            <CardHeader>
              <CardTitle>Aksi</CardTitle>
              <CardDescription>
                Validasi dulu sebelum menerapkan config.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => void handleLoad()}
                  disabled={busy !== null}
                >
                  {busy === 'load' ? (
                    <Spinner data-icon="inline-start" />
                  ) : (
                    <RefreshCwIcon data-icon="inline-start" />
                  )}
                  {busy === 'load' ? 'Memuat...' : 'Muat ulang'}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => void handleValidate()}
                  disabled={busy !== null}
                >
                  {busy === 'validate' ? (
                    <Spinner data-icon="inline-start" />
                  ) : (
                    <ShieldCheckIcon data-icon="inline-start" />
                  )}
                  {busy === 'validate' ? 'Memvalidasi...' : 'Validasi'}
                </Button>
                <Button
                  type="button"
                  onClick={() => void handleApply()}
                  disabled={busy !== null}
                >
                  {busy === 'apply' ? (
                    <Spinner data-icon="inline-start" />
                  ) : (
                    <SaveIcon data-icon="inline-start" />
                  )}
                  {busy === 'apply' ? 'Menerapkan...' : 'Terapkan'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void handleReload()}
                  disabled={busy !== null}
                >
                  {busy === 'reload' ? (
                    <Spinner data-icon="inline-start" />
                  ) : (
                    <PlayIcon data-icon="inline-start" />
                  )}
                  {busy === 'reload' ? 'Reload...' : 'Reload'}
                </Button>
              </div>

              {status && <StatusAlert status={status} />}

              {backup && (
                <p className="text-xs text-muted-foreground">
                  Backup: <code className="break-all">{backup}</code>
                </p>
              )}
            </CardContent>
          </Card>

          <OutputCard title="Validasi" value={validation} />
          <OutputCard title="Reload" value={reloadResult} />
        </aside>

        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>haproxy.cfg</CardTitle>
            <CardDescription className="truncate">
              {meta?.configPath ?? 'Memuat...'}
            </CardDescription>
            <CardAction>
              <Badge variant={dirty ? 'outline' : 'secondary'}>
                {dirty ? 'Belum diterapkan' : 'Tersimpan'}
              </Badge>
            </CardAction>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {meta && !meta.configExists && (
              <Alert>
                <AlertTriangleIcon />
                <AlertTitle>Config belum ada</AlertTitle>
                <AlertDescription>
                  Tulis config, lalu klik Terapkan untuk membuat file dan
                  me-reload HAProxy.
                </AlertDescription>
              </Alert>
            )}
            <Textarea
              aria-label="Isi haproxy.cfg"
              className="min-h-[52vh] resize-none font-mono text-xs leading-relaxed"
              value={content}
              onChange={(event) => setContent(event.target.value)}
              disabled={busy !== null}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              wrap="off"
            />
          </CardContent>
          <CardFooter className="justify-between gap-2">
            <span className="text-xs text-muted-foreground">
              Validasi memakai binary HAProxy; reload memakai master CLI.
            </span>
            <span className="shrink-0 text-xs text-muted-foreground">
              {content.length} karakter
            </span>
          </CardFooter>
        </Card>
      </main>

      <footer className="mx-auto max-w-7xl px-4 pb-6">
        <Separator className="mb-3" />
        <p className="text-xs text-muted-foreground">
          Fase 1: editor raw. Belum ada auth, diff, atau riwayat konfigurasi.
        </p>
      </footer>
    </div>
  )
}

export default App
