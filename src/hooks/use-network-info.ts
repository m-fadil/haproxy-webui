import { useEffect, useState } from 'react'
import { getNetworkInfo } from '@/api/haproxy'
import type { NetworkInfo } from '@/types/haproxy'

export function useNetworkInfo() {
  const [info, setInfo] = useState<NetworkInfo | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    getNetworkInfo()
      .then((data) => {
        if (!cancelled) setInfo(data)
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setError(reason instanceof Error ? reason.message : String(reason))
        }
      })
    return () => {
      cancelled = true
    }
  }, [])

  return { info, error }
}
