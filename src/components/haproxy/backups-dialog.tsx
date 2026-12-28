import { useState } from 'react'
import { HistoryIcon } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { getBackups } from '@/api/haproxy'
import { Button } from '@/components/ui/button'
import type { Backup } from '@/types/haproxy'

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

  function onOpenChange(next: boolean) {
    setOpen(next)
    if (!next) return
    setBackups(null)
    setError('')
    getBackups().then(setBackups, (reason: unknown) =>
      setError(reason instanceof Error ? reason.message : String(reason)),
    )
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
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {!error && !backups && <p role="status" className="text-sm">Loading...</p>}
          {backups?.length === 0 && <p className="text-sm">No backups yet.</p>}
          {backups && backups.length > 0 && (
            <ul className="flex max-h-80 flex-col gap-2 overflow-y-auto">
              {backups.map(({ name, createdAt }) => {
                const time = new Date(createdAt).toLocaleString()
                return (
                  <li key={name} className="flex items-center justify-between gap-2">
                    <span className="text-sm" title={name}>{time}</span>
                    <Button
                      type="button"
                      size="xs"
                      variant={dirty ? 'destructive' : 'outline'}
                      aria-label={`${dirty ? 'Discard changes and load' : 'Load'} backup from ${time}`}
                      onClick={() => {
                        setOpen(false)
                        onLoad(name)
                      }}
                    >
                      {dirty ? 'Discard changes and load' : 'Load'}
                    </Button>
                  </li>
                )
              })}
            </ul>
          )}
          <div className="mt-4 flex justify-end">
            <Dialog.Close asChild>
              <Button type="button" variant="outline">Close</Button>
            </Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
