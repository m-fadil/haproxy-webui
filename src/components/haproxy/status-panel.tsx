import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import type { ConfigResponse } from '@/types/haproxy'
import { MetaRow } from './meta-row'

export function StatusPanel({ meta }: { meta: ConfigResponse | null }) {
  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle>Status</CardTitle>
        <CardDescription>
          Files and processes used by the backend.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <MetaRow
          label="Config"
          value={meta?.configPath ?? 'Loading...'}
          exists={meta?.configExists ?? false}
          existsLabel="present"
          missingLabel="missing"
        />
        <Separator />
        <MetaRow
          label="Binary"
          value={meta?.binary ?? 'Loading...'}
          exists={meta?.binaryExists ?? false}
          existsLabel="available"
          missingLabel="not found"
        />
        <Separator />
        <MetaRow
          label="Socket"
          value={meta?.socket ?? 'Loading...'}
          exists={meta?.socketExists ?? false}
          existsLabel="available"
          missingLabel="not found"
        />
      </CardContent>
    </Card>
  )
}
