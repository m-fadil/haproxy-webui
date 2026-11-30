import { AlertTriangleIcon, CheckCircle2Icon, XCircleIcon } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import type { StatusMessage } from '@/types/haproxy'

export function StatusAlert({ status }: { status: StatusMessage }) {
  const error = status.kind === 'error'
  const Icon = error
    ? XCircleIcon
    : status.kind === 'success'
      ? CheckCircle2Icon
      : AlertTriangleIcon

  return (
    <Alert variant={error ? 'destructive' : 'default'}>
      <Icon />
      <AlertTitle>
        {error ? 'Failed' : status.kind === 'success' ? 'Success' : 'Info'}
      </AlertTitle>
      <AlertDescription>{status.text}</AlertDescription>
    </Alert>
  )
}
