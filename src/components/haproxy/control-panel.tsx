import {
  PlayIcon,
  RefreshCwIcon,
  SaveIcon,
  ShieldCheckIcon,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Spinner } from '@/components/ui/spinner'
import type { BusyState, StatusMessage } from '@/types/haproxy'
import { StatusAlert } from './status-alert'

type ControlPanelProps = {
  busy: BusyState
  status: StatusMessage | null
  backup: string | null
  onLoadFile: () => void
  onValidate: () => void
  onApply: () => void
  onReload: () => void
}

export function ControlPanel({
  busy,
  status,
  backup,
  onLoadFile,
  onValidate,
  onApply,
  onReload,
}: ControlPanelProps) {
  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle>Actions</CardTitle>
        <CardDescription>Validate before applying the config.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={onLoadFile}
            disabled={busy !== null}
          >
            {busy === 'load' ? (
              <Spinner data-icon="inline-start" />
            ) : (
              <RefreshCwIcon data-icon="inline-start" />
            )}
            {busy === 'load' ? 'Loading...' : 'Reload file'}
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={onValidate}
            disabled={busy !== null}
          >
            {busy === 'validate' ? (
              <Spinner data-icon="inline-start" />
            ) : (
              <ShieldCheckIcon data-icon="inline-start" />
            )}
            {busy === 'validate' ? 'Validating...' : 'Validate'}
          </Button>
          <Button type="button" onClick={onApply} disabled={busy !== null}>
            {busy === 'apply' ? (
              <Spinner data-icon="inline-start" />
            ) : (
              <SaveIcon data-icon="inline-start" />
            )}
            {busy === 'apply' ? 'Applying...' : 'Apply'}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={onReload}
            disabled={busy !== null}
          >
            {busy === 'reload' ? (
              <Spinner data-icon="inline-start" />
            ) : (
              <PlayIcon data-icon="inline-start" />
            )}
            {busy === 'reload' ? 'Reloading...' : 'Reload'}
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
  )
}
