import { useState, type FormEvent } from 'react'
import { setupPassword, submitPassword } from '@/api/haproxy'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { PasswordField } from './password-field'

type AuthScreenProps = {
  setupRequired: boolean
  onAuthenticated: () => Promise<void>
}

export function AuthScreen({ setupRequired, onAuthenticated }: AuthScreenProps) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const password = String(data.get('password') ?? '')
    setBusy(true)
    setError('')
    try {
      if (setupRequired) {
        await setupPassword(password, String(data.get('confirmPassword') ?? ''))
      } else {
        await submitPassword(password)
      }
      await onAuthenticated()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-background p-4 text-foreground">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>{setupRequired ? 'Create WebUI password' : 'Sign in to HAProxy WebUI'}</CardTitle>
        </CardHeader>
        <CardContent>
          <form className="flex flex-col gap-4" onSubmit={submit}>
            <PasswordField label="Password" name="password" newPassword={setupRequired} />
            {setupRequired && (
              <PasswordField label="Repeat password" name="confirmPassword" newPassword />
            )}
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <Button type="submit" disabled={busy}>
              {setupRequired ? 'Create password' : 'Sign in'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  )
}
