import { useMemo, useState } from 'react'
import { createTwoFilesPatch } from 'diff'
import {
  AlertTriangleIcon,
  SaveIcon,
  Wand2Icon,
} from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Spinner } from '@/components/ui/spinner'
import type { BindRow } from '@/lib/binds'
import { findFormatIssues, formatConfig } from '@/lib/config-format'
import { CodeEditor } from './code-editor'

type ConfigEditorProps = {
  content: string
  saved: string
  binds: BindRow[]
  jump: { line: number } | null
  configPath: string | null
  configExists: boolean | null
  dirty: boolean
  disabled: boolean
  applying: boolean
  onChange: (content: string) => void
  onApply: () => void
}

export function ConfigEditor({
  content,
  saved,
  binds,
  jump,
  configPath,
  configExists,
  dirty,
  disabled,
  applying,
  onChange,
  onApply,
}: ConfigEditorProps) {
  const issues = useMemo(() => findFormatIssues(content), [content])
  const [showDiff, setShowDiff] = useState(false)
  const [confirmingApply, setConfirmingApply] = useState(false)
  const conflicts = binds.flatMap((bind) =>
    bind.conflicts
      .filter((conflict) => conflict.level === 'error')
      .map(
        (conflict) =>
          `${bind.label} in ${bind.section} (line ${bind.line}): ${conflict.text}`,
      ),
  )
  const patch = useMemo(() => {
    if (!showDiff || !dirty) return null
    return createTwoFilesPatch(
      'haproxy.cfg (on disk)', 'haproxy.cfg (editor)', saved, content, '', '',
      { timeout: 100 },
    )
  }, [showDiff, dirty, saved, content])

  const format = () => {
    const formatted = formatConfig(content)
    if (formatted !== content) onChange(formatted)
  }

  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>haproxy.cfg</CardTitle>
        <CardDescription className="truncate">
          {configPath ?? 'Loading...'}
        </CardDescription>
        <CardAction className="flex items-center gap-1.5">
          {issues.length > 0 && (
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={format}
              disabled={disabled}
            >
              <Wand2Icon data-icon="inline-start" />
              Format
            </Button>
          )}
          {dirty && (
            <Button
              type="button"
              size="xs"
              variant="outline"
              aria-expanded={showDiff}
              onClick={() => setShowDiff(!showDiff)}
            >
              {showDiff ? 'Hide diff' : 'Diff'}
            </Button>
          )}
          {dirty && (
            <Button
              type="button"
              size="xs"
              onClick={() =>
                conflicts.length > 0 ? setConfirmingApply(true) : onApply()
              }
              disabled={disabled}
              title="Validate, write, and reload HAProxy"
            >
              {applying ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <SaveIcon data-icon="inline-start" />
              )}
              {applying ? 'Applying...' : 'Apply'}
            </Button>
          )}
          <Badge variant={dirty ? 'outline' : 'secondary'}>
            {dirty ? 'Not applied' : 'Saved'}
          </Badge>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {configExists === false && (
          <Alert>
            <AlertTriangleIcon />
            <AlertTitle>Config file does not exist yet</AlertTitle>
            <AlertDescription>
              Write a config, then click Apply to create the file and reload
              HAProxy.
            </AlertDescription>
          </Alert>
        )}

        {showDiff && dirty && (
          <pre aria-label="Config diff" className="max-h-80 overflow-auto rounded-md border p-3 text-xs">
            {patch ?? 'Too many changes to display the diff.'}
          </pre>
        )}

        <div className="relative min-w-0">
          <CodeEditor
            value={content}
            onChange={onChange}
            onFormat={format}
            disabled={disabled}
            jump={jump}
          />
          {issues.length > 0 && (
            <Alert className="pointer-events-none absolute right-2 bottom-2 z-10 max-w-sm shadow-lg">
              <AlertTriangleIcon />
              <AlertTitle>Config format needs attention</AlertTitle>
              <AlertDescription>
                <ul className="list-disc pl-4">
                  {issues.map((issue) => (
                    <li key={issue.code}>{issue.label}</li>
                  ))}
                </ul>
              </AlertDescription>
            </Alert>
          )}
        </div>
      </CardContent>
      <CardFooter className="justify-end">
        <span className="text-xs text-muted-foreground">
          {content.length} characters
        </span>
      </CardFooter>

      <AlertDialog open={confirmingApply} onOpenChange={setConfirmingApply}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Apply with port conflicts?</AlertDialogTitle>
            <AlertDialogDescription>
              HAProxy validation does not detect these conflicts.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <ul className="max-h-60 list-disc overflow-y-auto pl-4 text-sm text-destructive">
            {conflicts.map((conflict) => (
              <li key={conflict}>{conflict}</li>
            ))}
          </ul>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setConfirmingApply(false)
                onApply()
              }}
            >
              Apply anyway
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}
