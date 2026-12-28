import { useState } from 'react'
import {
  PlayIcon,
  RefreshCwIcon,
  ShieldCheckIcon,
} from 'lucide-react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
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
import { BackupsDialog } from './backups-dialog'
import { StatusAlert } from './status-alert'

type ControlPanelProps = {
  busy: BusyState
  status: StatusMessage | null
  backup: string | null
  dirty: boolean
  onLoadFile: () => void
  onLoadBackup: (name: string) => void
  onValidate: () => void
  onReload: () => void
}

export function ControlPanel({
  busy,
  status,
  backup,
  dirty,
  onLoadFile,
  onLoadBackup,
  onValidate,
  onReload,
}: ControlPanelProps) {
  const [confirmingLoad, setConfirmingLoad] = useState(false)

  function handleLoadFile() {
    if (dirty) {
      setConfirmingLoad(true)
      return
    }
    onLoadFile()
  }

  return (
    <>
      <Card size="sm">
        <CardHeader>
          <CardTitle>Actions</CardTitle>
          <CardDescription>
            Validate the editor or reload HAProxy; apply changes from the editor.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={handleLoadFile}
              disabled={busy !== null}
              title="Discard unsaved changes and read the config file again"
            >
              {busy === 'load' ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <RefreshCwIcon data-icon="inline-start" />
              )}
              {busy === 'load' ? 'Loading...' : 'Reload from disk'}
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={onValidate}
              disabled={busy !== null}
              title="Run haproxy -c against the editor content"
            >
              {busy === 'validate' ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <ShieldCheckIcon data-icon="inline-start" />
              )}
              {busy === 'validate' ? 'Validating...' : 'Validate'}
            </Button>
          </div>

          <Button
            type="button"
            variant="outline"
            onClick={onReload}
            disabled={busy !== null}
            title="Reload HAProxy using the file on disk"
          >
            {busy === 'reload' ? (
              <Spinner data-icon="inline-start" />
            ) : (
              <PlayIcon data-icon="inline-start" />
            )}
            {busy === 'reload' ? 'Reloading...' : 'Reload HAProxy'}
          </Button>

          <BackupsDialog
            dirty={dirty}
            disabled={busy !== null}
            onLoad={onLoadBackup}
          />

          <p className="text-xs text-muted-foreground">
            Validate checks unsaved editor content. Reload HAProxy uses the file
            on disk.
          </p>

          {status && <StatusAlert status={status} />}

          {backup && (
            <p className="text-xs text-muted-foreground">
              Backup: <code className="break-all">{backup}</code>
            </p>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={confirmingLoad} onOpenChange={setConfirmingLoad}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard unsaved changes?</AlertDialogTitle>
            <AlertDialogDescription>
              Reloading from disk replaces the editor with the saved
              haproxy.cfg. Your unsaved changes will be lost.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setConfirmingLoad(false)
                onLoadFile()
              }}
            >
              Reload from disk
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
