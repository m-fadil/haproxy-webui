import { useEffect, useState } from 'react'
import { getNetworkInfo } from '@/api/haproxy'
import type { NetworkInfo } from '@/types/haproxy'

// Refetches whenever `ready` turns true, so listeners follow each config action.
export function useNetworkInfo(ready: boolean) {
  const [info, setInfo] = useState<NetworkInfo | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!ready) return
    let cancelled = false
    getNetworkInfo()
      .then((data) => {
        if (cancelled) return
        setInfo(data)
        setError(null)
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setError(reason instanceof Error ? reason.message : String(reason))
        }
      })
    return () => {
      cancelled = true
    }
  }, [ready])

  return { info, error }
}
