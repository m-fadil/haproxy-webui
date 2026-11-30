import { useState } from 'react'
import {
  ChevronDownIcon,
  ChevronRightIcon,
  Trash2Icon,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { countDirectives } from '@/lib/haproxy-config'
import type { ConfigSection } from '@/lib/haproxy-config'

type SectionCardProps = {
  section: ConfigSection
  expanded: boolean
  onToggle: () => void
  onDelete: () => void
  onContentChange: (content: string) => void
  disabled: boolean
}

export function SectionCard({
  section,
  expanded,
  onToggle,
  onDelete,
  onContentChange,
  disabled,
}: SectionCardProps) {
  const [confirming, setConfirming] = useState(false)
  const title = section.name
    ? `${section.keyword} ${section.name}`
    : section.keyword
  const { binds, servers } = countDirectives(section.content)

  return (
    <div className="rounded-lg border bg-card">
      <div className="flex items-center gap-1 px-1.5 py-1">
        <button
          type="button"
          onClick={onToggle}
          className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-1.5 py-1 text-left outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50"
          aria-expanded={expanded}
        >
          {expanded ? (
            <ChevronDownIcon className="size-3.5 shrink-0 text-muted-foreground" />
          ) : (
            <ChevronRightIcon className="size-3.5 shrink-0 text-muted-foreground" />
          )}
          <code className="truncate text-xs font-medium">{title}</code>
          {(binds > 0 || servers > 0) && (
            <span className="shrink-0 text-[0.7rem] text-muted-foreground">
              {binds > 0 && `${binds} bind${binds === 1 ? '' : 's'}`}
              {binds > 0 && servers > 0 && ' · '}
              {servers > 0 && `${servers} server${servers === 1 ? '' : 's'}`}
            </span>
          )}
        </button>

        {confirming ? (
          <>
            <Button
              type="button"
              size="xs"
              variant="destructive"
              onClick={onDelete}
              disabled={disabled}
            >
              Delete
            </Button>
            <Button
              type="button"
              size="xs"
              variant="ghost"
              onClick={() => setConfirming(false)}
            >
              Cancel
            </Button>
          </>
        ) : (
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            onClick={() => setConfirming(true)}
            aria-label={`Delete ${title}`}
            disabled={disabled}
          >
            <Trash2Icon />
          </Button>
        )}
      </div>

      {expanded && (
        <Textarea
          aria-label={`${title} content`}
          className="min-h-24 resize-y rounded-t-none border-x-0 border-b-0 bg-transparent font-mono text-xs leading-relaxed"
          value={section.content}
          onChange={(event) => onContentChange(event.target.value)}
          disabled={disabled}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          wrap="off"
        />
      )}
    </div>
  )
}
