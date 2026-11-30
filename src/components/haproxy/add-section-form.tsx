import { useState } from 'react'
import { Button } from '@/components/ui/button'
import type { NewSectionInput, NewSectionType } from '@/lib/haproxy-config'

type AddSectionFormProps = {
  type: NewSectionType
  disabled: boolean
  onAdd: (input: NewSectionInput) => void
  onCancel: () => void
}

const inputClass =
  'h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50'

export function AddSectionForm({
  type,
  disabled,
  onAdd,
  onCancel,
}: AddSectionFormProps) {
  const [name, setName] = useState('')
  const [bind, setBind] = useState(':8080')
  const [server, setServer] = useState('127.0.0.1:3000')

  const isListener = type === 'listen'
  const canSubmit = !isListener || name.trim() !== ''

  return (
    <form
      className="flex flex-col gap-2 rounded-lg border border-dashed bg-muted/20 p-2.5"
      onSubmit={(event) => {
        event.preventDefault()
        if (disabled || !canSubmit) return
        onAdd({ type, name, bind, server })
      }}
    >
      <label className="flex flex-col gap-1 text-[0.7rem] text-muted-foreground">
        Name
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          className={inputClass}
          disabled={disabled}
          autoFocus
        />
      </label>

      {isListener && (
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 text-[0.7rem] text-muted-foreground">
            Bind
            <input
              value={bind}
              onChange={(event) => setBind(event.target.value)}
              className={inputClass}
              disabled={disabled}
            />
          </label>
          <label className="flex flex-col gap-1 text-[0.7rem] text-muted-foreground">
            Server
            <input
              value={server}
              onChange={(event) => setServer(event.target.value)}
              className={inputClass}
              disabled={disabled}
            />
          </label>
        </div>
      )}

      <div className="flex justify-end gap-2">
        <Button type="button" size="xs" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          type="submit"
          size="xs"
          disabled={disabled || !canSubmit}
        >
          Add
        </Button>
      </div>
    </form>
  )
}
