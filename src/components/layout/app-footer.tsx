import { Separator } from '@/components/ui/separator'

export function AppFooter() {
  return (
    <footer className="mx-auto max-w-7xl px-4 pb-6">
      <Separator className="mb-3" />
      <p className="text-xs text-muted-foreground">
        Phase 1: sections + raw editor. No diff or configuration history yet.
      </p>
    </footer>
  )
}
