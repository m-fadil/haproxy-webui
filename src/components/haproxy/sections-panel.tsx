import { useMemo, useState } from 'react'
import { PlusIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  appendSection,
  buildSection,
  parseHAProxyConfig,
  removeSection,
  replaceSection,
} from '@/lib/haproxy-config'
import type {
  ConfigSection,
  NewSectionInput,
  NewSectionType,
  SectionKind,
} from '@/lib/haproxy-config'
import { AddSectionForm } from './add-section-form'
import { SectionCard } from './section-card'

type Group = {
  kind: SectionKind
  label: string
  addLabel: string
  addType: NewSectionType | null
}

const GROUPS: Group[] = [
  { kind: 'global', label: 'Global', addLabel: '', addType: null },
  {
    kind: 'defaults',
    label: 'Defaults',
    addLabel: 'Add defaults',
    addType: 'defaults',
  },
  {
    kind: 'listen',
    label: 'Listeners',
    addLabel: 'Add listener',
    addType: 'listen',
  },
  { kind: 'other', label: 'Other', addLabel: '', addType: null },
]

type SectionsPanelProps = {
  content: string
  onChange: (content: string) => void
  disabled: boolean
}

export function SectionsPanel({
  content,
  onChange,
  disabled,
}: SectionsPanelProps) {
  const sections = useMemo(() => parseHAProxyConfig(content), [content])
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [adding, setAdding] = useState<NewSectionType | null>(null)

  function addSection(input: NewSectionInput) {
    onChange(appendSection(content, buildSection(input)))
    setAdding(null)
  }

  function toggleSection(id: string) {
    setExpanded((current) => ({ ...current, [id]: !current[id] }))
  }

  function deleteSection(section: ConfigSection) {
    onChange(removeSection(content, section))
  }

  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle>Sections</CardTitle>
        <CardDescription>
          Add or remove config blocks; edits stay in sync with the raw file.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {GROUPS.map((group) => {
          const groupSections = sections.filter(
            (section) => section.kind === group.kind,
          )
          const addType = group.addType

          if (group.kind === 'other' && groupSections.length === 0) return null

          return (
            <div key={group.kind} className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-medium text-muted-foreground">
                  {group.label}
                </h3>
                <span className="text-[0.7rem] text-muted-foreground">
                  {groupSections.length}
                </span>
              </div>

              {groupSections.map((section) => (
                <SectionCard
                  key={section.id}
                  section={section}
                  expanded={expanded[section.id] ?? false}
                  onToggle={() => toggleSection(section.id)}
                  onDelete={() => deleteSection(section)}
                  onContentChange={(next) =>
                    onChange(replaceSection(content, section, next))
                  }
                  disabled={disabled}
                />
              ))}

              {addType &&
                (adding === addType ? (
                  <AddSectionForm
                    type={addType}
                    disabled={disabled}
                    onAdd={addSection}
                    onCancel={() => setAdding(null)}
                  />
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="w-full border-dashed"
                    onClick={() => setAdding(addType)}
                    disabled={disabled}
                  >
                    <PlusIcon data-icon="inline-start" />
                    {group.addLabel}
                  </Button>
                ))}
            </div>
          )
        })}
      </CardContent>
    </Card>
  )
}
