import { useCallback, useEffect, useState } from 'react'
import { authRequiredEvent, getAuthStatus, type AuthStatus } from '@/api/haproxy'
import { ConfigEditor } from '@/components/haproxy/config-editor'
import { ControlPanel } from '@/components/haproxy/control-panel'
import { NetworkPanel } from '@/components/haproxy/network-panel'
import { OutputCard } from '@/components/haproxy/output-card'
import { StatusPanel } from '@/components/haproxy/status-panel'
import { AppFooter } from '@/components/layout/app-footer'
import { AppHeader } from '@/components/layout/app-header'
import { AuthScreen } from '@/components/layout/auth-screen'
import { Button } from '@/components/ui/button'
import { useHAProxyConfig } from '@/hooks/use-haproxy-config'
import { useNetworkInfo } from '@/hooks/use-network-info'

export default function App() {
  const [auth, setAuth] = useState<AuthStatus | null>(null)
  const [opened, setOpened] = useState(false)
  const [error, setError] = useState('')

  const applyAuthStatus = useCallback((status: AuthStatus) => {
    setAuth(status)
    setError('')
    if (status.authenticated) setOpened(true)
  }, [])

  const showAuthError = useCallback((err: unknown) => {
    setAuth(null)
    setError(err instanceof Error ? err.message : String(err))
  }, [])

  const loadAuth = useCallback(() => {
    void getAuthStatus().then(applyAuthStatus, showAuthError)
  }, [applyAuthStatus, showAuthError])

  useEffect(() => {
    loadAuth()
    window.addEventListener(authRequiredEvent, loadAuth)
    return () => window.removeEventListener(authRequiredEvent, loadAuth)
  }, [loadAuth])

  return (
    <>
      {opened && (
        <div hidden={!auth?.authenticated}>
          <Workspace authenticated={auth?.authenticated === true} />
        </div>
      )}
      {auth && !auth.authenticated && (
        <AuthScreen
          key={String(auth.setupRequired)}
          setupRequired={auth.setupRequired}
          onAuthenticated={async () => {
            const status = await getAuthStatus()
            if (!status.authenticated) throw new Error('Session cookie was not accepted.')
            applyAuthStatus(status)
          }}
        />
      )}
      {!auth && (
        <main className="grid min-h-dvh place-content-center gap-4 text-center">
          {error ? (
            <>
              <p role="alert">{error}</p>
              <Button onClick={loadAuth}>Retry</Button>
            </>
          ) : <p role="status">Checking session…</p>}
        </main>
      )}
    </>
  )
}

function Workspace({ authenticated }: { authenticated: boolean }) {
  const config = useHAProxyConfig()
  const network = useNetworkInfo()

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <AppHeader dirty={config.dirty} authenticated={authenticated} />

      <main className="mx-auto grid max-w-7xl gap-4 px-4 py-4 lg:grid-cols-[minmax(18rem,22rem)_minmax(0,1fr)]">
        <aside className="flex min-w-0 flex-col gap-4">
          <StatusPanel meta={config.meta} />
          <ControlPanel
            busy={config.busy}
            status={config.status}
            backup={config.backup}
            dirty={config.dirty}
            onLoadFile={() => void config.loadFile()}
            onValidate={() => void config.validate()}
            onReload={() => void config.reload()}
          />
          <OutputCard title="Validation" value={config.validation} />
          <OutputCard title="HAProxy reload" value={config.reloadResult} />
          <OutputCard title="Rollback reload" value={config.rollbackReload} />
        </aside>

        <div className="flex min-w-0 flex-col gap-4">
          <NetworkPanel info={network.info} error={network.error} />
          <ConfigEditor
            content={config.content}
            saved={config.saved}
            configPath={config.meta?.configPath ?? null}
            configExists={config.meta?.configExists ?? null}
            dirty={config.dirty}
            disabled={config.busy !== null}
            applying={config.busy === 'apply'}
            onChange={config.setContent}
            onApply={() => void config.apply()}
          />
        </div>
      </main>

      <AppFooter />
    </div>
  )
}
