// Splits HAProxy output so odd items are "[/path/haproxy.cfg:12]" references.
// The leading slash keeps socket addresses such as [0.0.0.0:80] as plain text.
export function splitLineRefs(output: string): string[] {
  return output.split(/(\[\/[^\]\n]+:\d+\])/)
}
