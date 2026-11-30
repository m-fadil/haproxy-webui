import { AlertTriangleIcon } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'

type ConfigEditorProps = {
  content: string
  configPath: string | null
  configExists: boolean | null
  dirty: boolean
  disabled: boolean
  onChange: (content: string) => void
}

export function ConfigEditor({
  content,
  configPath,
  configExists,
  dirty,
  disabled,
  onChange,
}: ConfigEditorProps) {
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>haproxy.cfg</CardTitle>
        <CardDescription className="truncate">
          {configPath ?? 'Loading...'}
        </CardDescription>
        <CardAction>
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
        <Textarea
          aria-label="haproxy.cfg content"
          className="min-h-[52vh] resize-none font-mono text-xs leading-relaxed"
          value={content}
          onChange={(event) => onChange(event.target.value)}
          disabled={disabled}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          wrap="off"
        />
      </CardContent>
      <CardFooter className="justify-between gap-2">
        <span className="text-xs text-muted-foreground">
          Validation uses the HAProxy binary; reload uses the master CLI.
        </span>
        <span className="shrink-0 text-xs text-muted-foreground">
          {content.length} characters
        </span>
      </CardFooter>
    </Card>
  )
}
