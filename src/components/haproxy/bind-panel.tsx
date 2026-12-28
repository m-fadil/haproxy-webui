import { Badge } from '@/components/ui/badge'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import type { BindRow } from '@/lib/binds'

export function BindPanel({
  binds,
  onSelect,
}: {
  binds: BindRow[]
  onSelect: (line: number) => void
}) {
  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle>Bind ports</CardTitle>
        <CardDescription>
          Binds in the editor. Validate, apply, or reload to refresh the
          listening status.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {binds.length === 0 ? (
          <p className="text-xs text-muted-foreground">No bind lines found.</p>
        ) : (
          <ul className="flex max-h-96 flex-col gap-1 overflow-y-auto">
            {binds.map((bind, index) => (
              <li key={index}>
                <button
                  type="button"
                  className="flex w-full items-center justify-between gap-2 rounded-md px-1.5 py-1 text-left outline-none hover:bg-muted focus-visible:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset"
                  title={`Go to line ${bind.line}`}
                  onClick={() => onSelect(bind.line)}
                >
                  <span className="min-w-0">
                    <code className="block truncate text-xs">{bind.label}</code>
                    <span className="block truncate text-[0.7rem] text-muted-foreground">
                      {bind.section} · line {bind.line}
                    </span>
                  </span>
                  <Badge
                    variant={bind.status === 'listening' ? 'secondary' : 'outline'}
                  >
                    {bind.status}
                  </Badge>
                </button>
                {bind.conflicts.map((conflict) => (
                  <p
                    key={conflict.text}
                    className={`px-1.5 pb-1 text-xs ${conflict.level === 'error' ? 'text-destructive' : 'text-amber-400'}`}
                  >
                    {conflict.level === 'error' ? 'Conflict: ' : 'Warning: '}
                    {conflict.text}
                  </p>
                ))}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
