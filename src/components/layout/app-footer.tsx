import { Separator } from '@/components/ui/separator'

export function AppFooter() {
  return (
    <footer className="mx-auto max-w-7xl px-4 pb-6">
      <Separator className="mb-3" />
      <p className="text-xs text-muted-foreground">
        Edit, compare, validate, and apply a single haproxy.cfg.
      </p>
    </footer>
  )
}
