import { useState, type FormEvent } from 'react'
import { Dialog } from 'radix-ui'
import { changePassword } from '@/api/haproxy'
import { Button } from '@/components/ui/button'
import { PasswordField } from './password-field'

export function PasswordSettings() {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [changed, setChanged] = useState(false)
  const [error, setError] = useState('')

  function onOpenChange(next: boolean) {
    if (busy) return
    setOpen(next)
    setChanged(false)
    setError('')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    setBusy(true)
    setError('')
    try {
      await changePassword(
        String(data.get('currentPassword') ?? ''),
        String(data.get('password') ?? ''),
        String(data.get('confirmPassword') ?? ''),
      )
      form.reset()
      setChanged(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Trigger asChild>
        <Button variant="outline" size="sm">Settings</Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 max-h-dvh w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-auto rounded-xl border bg-background p-6 shadow-lg">
          <Dialog.Title className="font-semibold">Change password</Dialog.Title>
          <Dialog.Description className="mt-1 mb-4 text-sm text-muted-foreground">
            Changing your password signs out all other sessions.
          </Dialog.Description>
          {changed ? (
            <div className="grid gap-4">
              <p role="status" className="text-sm">Password changed. Other sessions are signed out.</p>
              <Dialog.Close asChild><Button>Done</Button></Dialog.Close>
            </div>
          ) : (
            <form className="grid gap-4" onSubmit={submit}>
              <PasswordField label="Current password" name="currentPassword" />
              <PasswordField label="New password" name="password" newPassword />
              <PasswordField label="Repeat new password" name="confirmPassword" newPassword />
              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
              <div className="flex justify-end gap-2">
                <Dialog.Close asChild>
                  <Button type="button" variant="outline" disabled={busy}>Cancel</Button>
                </Dialog.Close>
                <Button type="submit" disabled={busy}>Change password</Button>
              </div>
            </form>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
