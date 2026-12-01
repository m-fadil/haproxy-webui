import { Badge } from '@/components/ui/badge'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import type { NetworkInfo } from '@/types/haproxy'

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <span className="shrink-0 text-xs text-muted-foreground">{label}</span>
      <code className="truncate text-xs" title={value}>
        {value}
      </code>
    </div>
  )
}

export function NetworkPanel({
  info,
  error,
}: {
  info: NetworkInfo | null
  error: string | null
}) {
  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle>Network</CardTitle>
        <CardDescription>
          Names and addresses to use in bind and server lines.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {!info && !error && (
          <p className="text-xs text-muted-foreground">
            Detecting host network...
          </p>
        )}

        {error && <p className="text-xs text-destructive">{error}</p>}

        {info && (
          <>
            <div className="flex flex-col gap-1.5">
              <InfoRow label="Hostname" value={info.hostname} />
              {info.fqdn && <InfoRow label="FQDN" value={info.fqdn} />}
              {info.tailnet && <InfoRow label="Tailnet" value={info.tailnet} />}
              <InfoRow label="WebUI" value={window.location.origin} />
            </div>

            <Separator />

            {info.addresses.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No non-loopback interface addresses detected.
              </p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {info.addresses.map((address) => (
                  <li
                    key={`${address.interface}-${address.address}`}
                    className="flex items-center justify-between gap-2"
                  >
                    <div className="flex min-w-0 items-center gap-1.5">
                      <code className="truncate text-xs" title={address.address}>
                        {address.address}
                      </code>
                      {address.tailscale && (
                        <Badge variant="secondary" className="h-4 px-1.5 text-[0.6rem]">
                          tailscale
                        </Badge>
                      )}
                    </div>
                    <span className="shrink-0 text-[0.7rem] text-muted-foreground">
                      {address.interface} · {address.family}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
