import { useState } from 'react'
import { HistoryIcon } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { deleteBackup, getBackups } from '@/api/haproxy'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import type { Backup } from '@/types/haproxy'

const errorText = (reason: unknown) =>
  reason instanceof Error ? reason.message : String(reason)

export function BackupsDialog({
  dirty,
  disabled,
  onLoad,
}: {
  dirty: boolean
  disabled: boolean
  onLoad: (name: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [backups, setBackups] = useState<Backup[] | null>(null)
  const [error, setError] = useState('')
  const [deleting, setDeleting] = useState(false)

  function onOpenChange(next: boolean) {
    setOpen(next)
    if (!next) return
    setBackups(null)
    setError('')
    getBackups().then(setBackups, (reason: unknown) => setError(errorText(reason)))
  }

  // Deletes only the listed backups, so one created meanwhile is kept.
  async function remove(targets: Backup[]) {
    setDeleting(true)
    setError('')
    const results = await Promise.allSettled(
      targets.map(({ name }) => deleteBackup(name)),
    )
    const failed = results.find((result) => result.status === 'rejected')
    try {
      setBackups(await getBackups())
      if (failed) setError(errorText(failed.reason))
    } catch (reason) {
      setError(errorText(reason))
    }
    setDeleting(false)
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Trigger asChild>
        <Button type="button" variant="outline" disabled={disabled}>
          <HistoryIcon data-icon="inline-start" />
          Backups
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 max-h-dvh w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-auto rounded-xl border bg-background p-6 shadow-lg">
          <Dialog.Title className="font-semibold">Backups</Dialog.Title>
          <Dialog.Description className="mt-1 mb-4 text-sm text-muted-foreground">
            Each one is the config that an apply replaced. Loading a backup only
            changes the editor; nothing is written until you apply.
          </Dialog.Description>
          {dirty && (
            <p className="mb-4 text-sm text-destructive">
              Your unsaved changes will be lost if you load a backup.
            </p>
          )}
          {error && <p role="alert" className="mb-2 text-sm text-destructive">{error}</p>}
          {!error && !backups && <p role="status" className="text-sm">Loading...</p>}
          {backups?.length === 0 && <p className="text-sm">No backups yet.</p>}
          {backups && backups.length > 0 && (
            <ul className="flex max-h-80 flex-col gap-2 overflow-y-auto">
              {backups.map((backup) => {
                const { name } = backup
                const time = new Date(backup.createdAt).toLocaleString()
                return (
                  <li key={name} className="flex items-center justify-between gap-2">
                    <span className="text-sm" title={name}>{time}</span>
                    <span className="flex shrink-0 gap-1.5">
                      <Button
                        type="button"
                        size="xs"
                        variant={dirty ? 'destructive' : 'outline'}
                        aria-label={`${dirty ? 'Discard changes and load' : 'Load'} backup from ${time}`}
                        disabled={deleting}
                        onClick={() => {
                          setOpen(false)
                          onLoad(name)
                        }}
                      >
                        {dirty ? 'Discard changes and load' : 'Load'}
                      </Button>
                      <DeleteButton
                        text="Delete"
                        label={`Delete backup from ${time}`}
                        title={`Delete the backup from ${time}?`}
                        disabled={deleting}
                        onConfirm={() => void remove([backup])}
                      />
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
          <div className="mt-4 flex items-center justify-end gap-2">
            {backups && backups.length > 1 && (
              <DeleteButton
                text="Delete all"
                title={`Delete all ${backups.length} backups?`}
                disabled={deleting}
                onConfirm={() => void remove(backups)}
              />
            )}
            <Dialog.Close asChild>
              <Button type="button" variant="outline">Close</Button>
            </Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function DeleteButton({
  text,
  label,
  title,
  disabled,
  onConfirm,
}: {
  text: string
  label?: string
  title: string
  disabled: boolean
  onConfirm: () => void
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          type="button"
          size={label ? 'xs' : 'default'}
          variant="destructive"
          aria-label={label}
          disabled={disabled}
        >
          {text}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>
            This cannot be undone. The active haproxy.cfg is not changed.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onConfirm}>
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
