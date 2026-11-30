const SECTION_KEYWORDS: Record<string, true> = {
  global: true,
  defaults: true,
  frontend: true,
  backend: true,
  listen: true,
  peers: true,
  resolvers: true,
  userlist: true,
  program: true,
  'http-errors': true,
  ring: true,
  cache: true,
  'log-forward': true,
  mailers: true,
  'fcgi-app': true,
  'crt-store': true,
}

// These keywords are also valid proxy directives (for example
// "resolvers dns" inside defaults). Indented occurrences must stay directives.
const INDENTED_SECTION_KEYWORDS: Record<string, true> = {
  global: true,
  defaults: true,
  frontend: true,
  backend: true,
  listen: true,
  userlist: true,
  program: true,
  ring: true,
  'log-forward': true,
  'fcgi-app': true,
  'crt-store': true,
}

export type SectionKind = 'global' | 'defaults' | 'listen' | 'other'

export type ConfigSection = {
  id: string
  keyword: string
  name: string
  kind: SectionKind
  start: number
  end: number
  content: string
}

export type NewSectionType = 'defaults' | 'listen'

export type NewSectionInput = {
  type: NewSectionType
  name: string
  bind?: string
  server?: string
}

function sectionKind(keyword: string): SectionKind {
  switch (keyword) {
    case 'global':
    case 'defaults':
    case 'listen':
      return keyword
    default:
      return 'other'
  }
}

function headerKeyword(line: string): string | null {
  const trimmed = line.trim()
  if (!trimmed || trimmed.startsWith('#')) return null

  const [keyword] = trimmed.split(/\s+/)
  if (!Object.hasOwn(SECTION_KEYWORDS, keyword)) return null

  const indented = line !== line.trimStart()
  if (indented && !Object.hasOwn(INDENTED_SECTION_KEYWORDS, keyword)) {
    return null
  }
  return keyword
}

// Section ranges stop before trailing blank lines and comments so those stay
// in the raw file when a section is edited or deleted.
function sectionContentEnd(lines: string[], start: number, end: number): number {
  let index = end
  while (index > start + 1) {
    const line = lines[index - 1].trim()
    if (line !== '' && !line.startsWith('#')) break
    index -= 1
  }
  return index
}

// parseHAProxyConfig splits the file at section headers. Directives and
// comments stay inside the section they belong to.
export function parseHAProxyConfig(content: string): ConfigSection[] {
  const lines = content.split('\n')
  const sections: ConfigSection[] = []
  const occurrences = new Map<string, number>()
  let current: { keyword: string; name: string; start: number } | null = null

  function pushSection(end: number) {
    if (!current) return

    const contentEnd = sectionContentEnd(lines, current.start, end)
    const identity = `${current.keyword}\u0000${current.name}`
    const occurrence = (occurrences.get(identity) ?? 0) + 1
    occurrences.set(identity, occurrence)

    sections.push({
      id: `${current.keyword}:${current.name}:${occurrence}`,
      keyword: current.keyword,
      name: current.name,
      kind: sectionKind(current.keyword),
      start: current.start,
      end: contentEnd,
      content: lines.slice(current.start, contentEnd).join('\n'),
    })
  }

  lines.forEach((line, index) => {
    const keyword = headerKeyword(line)
    if (!keyword) return

    pushSection(index)
    const [, name = ''] = line.trim().split(/\s+/)
    current = { keyword, name, start: index }
  })
  pushSection(lines.length)

  return sections
}

export function countDirectives(content: string) {
  let binds = 0
  let servers = 0

  for (const line of content.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const [keyword] = trimmed.split(/\s+/)
    if (keyword === 'bind') binds += 1
    if (keyword === 'server') servers += 1
  }

  return { binds, servers }
}

export function replaceSection(
  content: string,
  section: ConfigSection,
  nextContent: string,
): string {
  const lines = content.split('\n')
  lines.splice(
    section.start,
    section.end - section.start,
    ...nextContent.split('\n'),
  )
  return lines.join('\n')
}

export function removeSection(
  content: string,
  section: ConfigSection,
): string {
  const lines = content.split('\n')
  lines.splice(section.start, section.end - section.start)

  const previous = section.start - 1
  if (
    previous >= 0 &&
    lines[previous]?.trim() === '' &&
    lines[previous + 1]?.trim() === ''
  ) {
    lines.splice(previous, 1)
  }

  return lines.join('\n').replace(/\n{2,}$/, '\n')
}

export function buildSection({
  type,
  name,
  bind,
  server,
}: NewSectionInput): string {
  const trimmedName = name.trim()
  const header = (keyword: string) =>
    trimmedName ? `${keyword} ${trimmedName}` : keyword

  if (type === 'listen') {
    return [
      header('listen'),
      `    bind ${bind?.trim() || ':8080'}`,
      `    server app ${server?.trim() || '127.0.0.1:3000'}`,
    ].join('\n')
  }

  return [
    header('defaults'),
    '    mode tcp',
    '    timeout connect 5s',
    '    timeout client 1h',
    '    timeout server 1h',
  ].join('\n')
}

export function appendSection(content: string, section: string): string {
  const base = content.replace(/\s+$/, '')
  return base ? `${base}\n\n${section}\n` : `${section}\n`
}
