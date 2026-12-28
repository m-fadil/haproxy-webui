import { Badge } from '@/components/ui/badge'
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { ScrollArea } from '@/components/ui/scroll-area'
import { splitLineRefs } from '@/lib/line-refs'
import type { ReloadResponse, ValidationResponse } from '@/types/haproxy'

export function OutputCard({
  title,
  value,
  onSelectLine,
}: {
  title: string
  value: ValidationResponse | ReloadResponse | null
  onSelectLine?: (line: number) => void
}) {
  if (!value) return null

  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardAction>
          <Badge variant={value.ok ? 'secondary' : 'destructive'}>
            {value.ok ? 'OK' : 'Failed'}
          </Badge>
        </CardAction>
      </CardHeader>
      <CardContent>
        <ScrollArea className="rounded-lg border bg-muted/40 *:data-[slot=scroll-area-viewport]:max-h-40">
          <pre className="p-3 font-mono text-xs whitespace-pre-wrap break-words">
            {!value.output && 'No output.'}
            {onSelectLine
              ? splitLineRefs(value.output).map((part, index) => {
                  if (index % 2 === 0) return part
                  const line = Number(/:(\d+)\]$/.exec(part)?.[1])
                  return (
                    <button
                      key={index}
                      type="button"
                      className="rounded-sm text-left break-all text-primary underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                      title={part}
                      onClick={() => onSelectLine(line)}
                    >
                      line {line}
                    </button>
                  )
                })
              : value.output}
          </pre>
        </ScrollArea>
      </CardContent>
    </Card>
  )
}
