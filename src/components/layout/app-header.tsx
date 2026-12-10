import { FileCode2Icon } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { PasswordSettings } from './password-settings'

export function AppHeader({ dirty, authenticated }: { dirty: boolean; authenticated: boolean }) {
  return (
    <header className="border-b border-border/60">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <FileCode2Icon className="size-4" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-sm font-semibold">HAProxy WebUI</h1>
            <p className="truncate text-xs text-muted-foreground">
              Manage haproxy.cfg straight from the browser.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={dirty ? 'outline' : 'secondary'}>
            {dirty ? 'Not applied' : 'Saved'}
          </Badge>
          {authenticated && <PasswordSettings />}
        </div>
      </div>
    </header>
  )
}
