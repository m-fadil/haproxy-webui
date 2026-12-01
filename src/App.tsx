import { ConfigEditor } from '@/components/haproxy/config-editor'
import { ControlPanel } from '@/components/haproxy/control-panel'
import { NetworkPanel } from '@/components/haproxy/network-panel'
import { OutputCard } from '@/components/haproxy/output-card'
import { StatusPanel } from '@/components/haproxy/status-panel'
import { AppFooter } from '@/components/layout/app-footer'
import { AppHeader } from '@/components/layout/app-header'
import { useHAProxyConfig } from '@/hooks/use-haproxy-config'
import { useNetworkInfo } from '@/hooks/use-network-info'

export default function App() {
  const config = useHAProxyConfig()
  const network = useNetworkInfo()

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <AppHeader dirty={config.dirty} />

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
