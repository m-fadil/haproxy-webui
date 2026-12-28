import { useState } from 'react'
import { testConnection } from '@/api/haproxy'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { serverTargets, sortBinds, type BindRow, type BindSort } from '@/lib/binds'
import type { ConnectionTest } from '@/types/haproxy'

export function BindPanel({
  binds,
  onSelect,
}: {
  binds: BindRow[]
  onSelect: (line: number) => void
}) {
  // Keyed by address, so editing a server drops its old result.
  const [tests, setTests] = useState<Record<string, ConnectionTest | 'testing'>>({})
  const [sort, setSort] = useState<BindSort>('config')
  const rows = sortBinds(binds, sort).map((bind) => {
    const targets = serverTargets(bind)
    return { bind, targets, addresses: targets.flatMap(({ address }) => address ?? []) }
  })
  const allAddresses = [...new Set(rows.flatMap(({ addresses }) => addresses))]
  const isTesting = (address: string) => tests[address] === 'testing'

  function test(addresses: string[]) {
    for (const address of addresses) {
      const finish = (result: ConnectionTest | 'testing') =>
        setTests((current) => ({ ...current, [address]: result }))
      finish('testing')
      testConnection(address).then(finish, (reason: unknown) =>
        finish({
          ok: false,
          durationMs: 0,
          error: reason instanceof Error ? reason.message : String(reason),
        }),
      )
    }
  }

  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle>Bind ports</CardTitle>
        <CardDescription>
          Binds in the editor. Validate, apply, or reload to refresh the
          listening status. Test connects to the servers behind a bind.
        </CardDescription>
        {allAddresses.length > 0 && (
          <CardAction>
            <Button
              type="button"
              size="xs"
              variant="outline"
              disabled={allAddresses.some(isTesting)}
              onClick={() => test(allAddresses)}
            >
              Test all
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        {binds.length > 1 && (
          <label className="mb-2 flex items-center gap-2 px-1.5 text-xs text-muted-foreground">
            Sort by
            <select
              className="h-6 rounded-md border bg-background px-1.5 text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
              value={sort}
              onChange={(event) => setSort(event.target.value as BindSort)}
            >
              <option value="config">Config order</option>
              <option value="port">Port</option>
              <option value="name">Name</option>
              <option value="status">Status (problems first)</option>
            </select>
          </label>
        )}
        {binds.length === 0 ? (
          <p className="text-xs text-muted-foreground">No bind lines found.</p>
        ) : (
          <ul className="flex max-h-96 flex-col gap-1 overflow-y-auto">
            {rows.map(({ bind, targets, addresses }, index) => (
              <li key={index}>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-md px-1.5 py-1 text-left outline-none hover:bg-muted focus-visible:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset"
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
                  {addresses.length > 0 && (
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      aria-label={`Test servers behind ${bind.label} in ${bind.section}`}
                      disabled={addresses.some(isTesting)}
                      onClick={() => test(addresses)}
                    >
                      Test
                    </Button>
                  )}
                </div>
                {bind.conflicts.map((conflict) => (
                  <p
                    key={conflict.text}
                    className={`px-1.5 pb-1 text-xs ${conflict.level === 'error' ? 'text-destructive' : 'text-amber-400'}`}
                  >
                    {conflict.level === 'error' ? 'Conflict: ' : 'Warning: '}
                    {conflict.text}
                  </p>
                ))}
                <div aria-live="polite">
                  {targets.map(({ label, address }, targetIndex) => {
                    const result = address === null ? 'untestable' : tests[address]
                    if (!result) return null
                    const failed = typeof result === 'object' && !result.ok
                    return (
                      <p
                        key={targetIndex}
                        className={`px-1.5 pb-1 text-xs break-words ${failed ? 'text-destructive' : 'text-muted-foreground'}`}
                      >
                        <code>{address ?? label}</code> · {describe(result)}
                      </p>
                    )
                  })}
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

function describe(result: ConnectionTest | 'testing' | 'untestable') {
  if (result === 'testing') return 'testing...'
  if (result === 'untestable') return 'cannot be tested'
  if (!result.ok) return `failed: ${result.error}`
  return `connected · ${result.durationMs < 1 ? '<1' : result.durationMs} ms`
}
