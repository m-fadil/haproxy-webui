import { Badge } from '@/components/ui/badge'

export function MetaRow({
  label,
  value,
  exists,
  existsLabel,
  missingLabel,
}: {
  label: string
  value: string
  exists: boolean
  existsLabel: string
  missingLabel: string
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">{label}</span>
        <Badge variant={exists ? 'secondary' : 'destructive'}>
          {exists ? existsLabel : missingLabel}
        </Badge>
      </div>
      <code className="truncate text-xs" title={value}>
        {value}
      </code>
    </div>
  )
}
