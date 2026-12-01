export type ConfigFormatIssue = {
  code: 'bom' | 'crlf' | 'trailing-whitespace' | 'missing-final-newline' | 'blank-line-eof'
  label: string
}

// HAProxy warns about CRLF and a missing final newline, so surface both before
// validation turns them into errors.
export function findFormatIssues(content: string): ConfigFormatIssue[] {
  if (content === '') return []

  const normalized = content.replace(/\r\n?/g, '\n')
  const issues: ConfigFormatIssue[] = []
  if (content.startsWith('\uFEFF')) {
    issues.push({ code: 'bom', label: 'Byte order mark at the start of the file' })
  }
  if (content.includes('\r')) {
    issues.push({ code: 'crlf', label: 'CRLF or CR line endings; HAProxy expects LF' })
  }
  if (/[ \t]+(?=\n|$)/.test(normalized)) {
    issues.push({ code: 'trailing-whitespace', label: 'Trailing whitespace on one or more lines' })
  }
  if (!normalized.endsWith('\n')) {
    issues.push({ code: 'missing-final-newline', label: 'No newline at the end of the file' })
  } else if (normalized.trim() === '' || /\n[ \t]*\n$/.test(normalized)) {
    issues.push({ code: 'blank-line-eof', label: 'Blank line at the end of the file' })
  }
  return issues
}

export function formatConfig(content: string): string {
  const lines = content
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/, ''))

  while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()
  return lines.length > 0 ? `${lines.join('\n')}\n` : ''
}
