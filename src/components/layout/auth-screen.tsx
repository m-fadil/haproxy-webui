import { useState, type FormEvent } from 'react'
import { submitPassword } from '@/api/haproxy'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

type AuthScreenProps = {
  setupRequired: boolean
  onAuthenticated: () => Promise<void>
}

const inputClass = 'h-9 w-full rounded-md border bg-background px-3'

export function AuthScreen({ setupRequired, onAuthenticated }: AuthScreenProps) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const password = String(data.get('password') ?? '')
    const setupToken = setupRequired ? String(data.get('setupToken') ?? '').trim() : undefined
    setBusy(true)
    setError('')
    try {
      await submitPassword(password, setupToken)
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
          {setupRequired && (
            <CardDescription>
              Read the setup token from the file shown in the server logs. In Docker Compose,
              run <code>docker compose exec webui cat /config/.webui-setup-token</code>.
            </CardDescription>
          )}
        </CardHeader>
        <CardContent>
          <form className="flex flex-col gap-4" onSubmit={submit}>
            {setupRequired && (
              <label className="grid gap-1 text-sm">
                Setup token
                <input className={inputClass} name="setupToken" autoComplete="off" required />
              </label>
            )}
            <label className="grid gap-1 text-sm">
              Password
              <input
                className={inputClass}
                name="password"
                type="password"
                autoComplete={setupRequired ? 'new-password' : 'current-password'}
                minLength={setupRequired ? 12 : undefined}
                maxLength={1024}
                required
              />
            </label>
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
