import { Separator } from '@/components/ui/separator'

export function AppFooter() {
  return (
    <footer className="mx-auto max-w-7xl px-4 pb-6">
      <Separator className="mb-3" />
      <p className="text-xs text-muted-foreground">
        Edit, format, validate, and apply a single haproxy.cfg. No diff or
        configuration history yet.
      </p>
    </footer>
  )
}
