import { describe, expect, it } from 'vitest'
import { findFormatIssues, formatConfig } from './config-format'

describe('findFormatIssues', () => {
  it('accepts a clean config', () => {
    expect(findFormatIssues('global\n    maxconn 100\n')).toEqual([])
    expect(findFormatIssues('')).toEqual([])
  })

  it('reports CRLF, trailing whitespace, and a missing final newline', () => {
    const issues = findFormatIssues('global \r\n    maxconn 100')

    expect(issues.map((issue) => issue.code)).toEqual([
      'crlf',
      'trailing-whitespace',
      'missing-final-newline',
    ])
  })

  it('reports blank lines at the end of the file', () => {
    const issues = findFormatIssues('global\n\n')

    expect(issues.map((issue) => issue.code)).toEqual(['blank-line-eof'])
  })

  it('reports a blank-only file', () => {
    expect(findFormatIssues('\n').map((issue) => issue.code)).toEqual([
      'blank-line-eof',
    ])
  })

  it('reports a BOM and lone CR line endings', () => {
    expect(
      findFormatIssues('\uFEFFglobal\rmaxconn 100').map((issue) => issue.code),
    ).toEqual(['bom', 'crlf', 'missing-final-newline'])
  })

  it('clears all reported issues after formatting', () => {
    const samples = [
      'global \r\n    maxconn 100\r\n\r\n',
      '\uFEFFglobal\rmaxconn 100',
      '\n',
      'a \u2028b\n',
    ]

    for (const sample of samples) {
      expect(findFormatIssues(formatConfig(sample))).toEqual([])
    }
  })
})

describe('formatConfig', () => {
  it('normalizes line endings and the end of the file', () => {
    expect(formatConfig('\uFEFFglobal  \r\n    maxconn 100\r\n\r\n')).toBe(
      'global\n    maxconn 100\n',
    )
  })

  it('keeps an empty config empty', () => {
    expect(formatConfig('\n \n')).toBe('')
  })

  it('is idempotent', () => {
    const formatted = formatConfig('global\t\r\n\n')
    expect(formatConfig(formatted)).toBe(formatted)
  })
})
