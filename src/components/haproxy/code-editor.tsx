import { useEffect, useRef } from 'react'
import { basicSetup } from 'codemirror'
import { indentWithTab } from '@codemirror/commands'
import { indentUnit } from '@codemirror/language'
import { Compartment, EditorState, Transaction } from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'

type CodeEditorProps = {
  value: string
  onChange: (value: string) => void
  onFormat: () => void
  disabled: boolean
  // Each new object moves the cursor to that line.
  jump: { line: number } | null
}

const theme = EditorView.theme(
  {
    '&': {
      height: '100%',
      backgroundColor: 'transparent',
      color: 'var(--foreground)',
    },
    '.cm-scroller': {
      fontFamily:
        'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace',
      fontSize: '0.75rem',
      lineHeight: '1.6',
    },
    '&.cm-focused': { outline: 'none' },
    '.cm-content': { caretColor: 'var(--foreground)' },
    '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--foreground)' },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection':
      {
        backgroundColor: 'color-mix(in oklch, var(--primary) 25%, transparent)',
      },
    '.cm-selectionMatch': {
      backgroundColor: 'color-mix(in oklch, var(--primary) 20%, transparent)',
    },
    '.cm-activeLine': {
      backgroundColor: 'color-mix(in oklch, var(--muted) 45%, transparent)',
    },
    '.cm-activeLineGutter': { backgroundColor: 'transparent' },
    '.cm-gutters': {
      backgroundColor: 'transparent',
      color: 'var(--muted-foreground)',
      borderRight: '1px solid var(--border)',
    },
    '.cm-matchingBracket, &.cm-focused .cm-matchingBracket': {
      backgroundColor: 'color-mix(in oklch, var(--primary) 20%, transparent)',
      outline: 'none',
    },
    '.cm-panels': {
      backgroundColor: 'var(--card)',
      color: 'var(--card-foreground)',
    },
    '.cm-tooltip': {
      backgroundColor: 'var(--popover)',
      color: 'var(--popover-foreground)',
      border: '1px solid var(--border)',
    },
  },
  { dark: true },
)

export function CodeEditor({
  value,
  onChange,
  onFormat,
  disabled,
  jump,
}: CodeEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<EditorView | null>(null)
  const readOnly = useRef(new Compartment())
  const initial = useRef({ value, disabled })
  const latest = useRef({ onChange, onFormat, disabled })
  const applyingExternal = useRef(false)

  useEffect(() => {
    latest.current = { onChange, onFormat, disabled }
  })

  useEffect(() => {
    const parent = hostRef.current
    if (!parent) return

    const view = new EditorView({
      doc: initial.current.value,
      parent,
      extensions: [
        basicSetup,
        theme,
        indentUnit.of('    '),
        EditorState.languageData.of(() => [{ commentTokens: { line: '#' } }]),
        EditorView.contentAttributes.of({
          'aria-label': 'haproxy.cfg content',
          spellcheck: 'false',
        }),
        readOnly.current.of([
          EditorState.readOnly.of(initial.current.disabled),
          EditorView.editable.of(!initial.current.disabled),
        ]),
        keymap.of([
          indentWithTab,
          {
            key: 'Mod-Shift-f',
            preventDefault: true,
            run: () => {
              if (latest.current.disabled) return false
              latest.current.onFormat()
              return true
            },
          },
        ]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !applyingExternal.current) {
            latest.current.onChange(update.state.doc.toString())
          }
        }),
      ],
    })
    viewRef.current = view

    return () => {
      view.destroy()
      viewRef.current = null
    }
  }, [])

  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    const current = view.state.doc.toString()
    const next = value.replace(/\r\n?/g, '\n')
    // CodeMirror stores LF internally; CRLF input is already the same text.
    if (current === next) return
    const { anchor, head } = view.state.selection.main
    applyingExternal.current = true
    try {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
        selection: {
          anchor: Math.min(anchor, next.length),
          head: Math.min(head, next.length),
        },
        annotations: Transaction.addToHistory.of(false),
      })
    } finally {
      applyingExternal.current = false
    }
  }, [value])

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: readOnly.current.reconfigure([
        EditorState.readOnly.of(disabled),
        EditorView.editable.of(!disabled),
      ]),
    })
  }, [disabled])

  useEffect(() => {
    const view = viewRef.current
    if (!view || !jump) return
    const { from } = view.state.doc.line(Math.min(jump.line, view.state.doc.lines))
    view.dispatch({
      selection: { anchor: from },
      effects: EditorView.scrollIntoView(from, { y: 'center' }),
    })
    view.focus()
  }, [jump])

  return (
    <div
      ref={hostRef}
      className="h-[52vh] min-h-64 overflow-hidden rounded-lg border border-input bg-input/20 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50"
    />
  )
}
