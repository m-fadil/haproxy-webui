import { Badge } from '@/components/ui/badge'
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { ScrollArea } from '@/components/ui/scroll-area'
import type { ReloadResponse, ValidationResponse } from '@/types/haproxy'

export function OutputCard({
  title,
  value,
}: {
  title: string
  value: ValidationResponse | ReloadResponse | null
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
        <ScrollArea className="max-h-40 rounded-lg border bg-muted/40">
          <pre className="p-3 font-mono text-xs whitespace-pre-wrap break-words">
            {value.output || 'No output.'}
          </pre>
        </ScrollArea>
      </CardContent>
    </Card>
  )
}
