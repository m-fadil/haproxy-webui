import { ConfigEditor } from '@/components/haproxy/config-editor'
import { ControlPanel } from '@/components/haproxy/control-panel'
import { OutputCard } from '@/components/haproxy/output-card'
import { SectionsPanel } from '@/components/haproxy/sections-panel'
import { StatusPanel } from '@/components/haproxy/status-panel'
import { AppFooter } from '@/components/layout/app-footer'
import { AppHeader } from '@/components/layout/app-header'
import { useHAProxyConfig } from '@/hooks/use-haproxy-config'

export default function App() {
  const config = useHAProxyConfig()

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
            onLoadFile={() => void config.loadFile()}
            onValidate={() => void config.validate()}
            onApply={() => void config.apply()}
            onReload={() => void config.reload()}
          />
          <OutputCard title="Validation" value={config.validation} />
          <OutputCard title="Reload" value={config.reloadResult} />
          <OutputCard title="Rollback reload" value={config.rollbackReload} />
        </aside>

        <div className="flex min-w-0 flex-col gap-4">
          <SectionsPanel
            content={config.content}
            onChange={config.setContent}
            disabled={config.busy !== null}
          />
          <ConfigEditor
            content={config.content}
            configPath={config.meta?.configPath ?? null}
            configExists={config.meta?.configExists ?? null}
            dirty={config.dirty}
            disabled={config.busy !== null}
            onChange={config.setContent}
          />
        </div>
      </main>

      <AppFooter />
    </div>
  )
}
