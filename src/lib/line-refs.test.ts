import { expect, it } from 'vitest'
import { splitLineRefs } from './line-refs'

it('separates config line references but not socket addresses', () => {
  expect(
    splitLineRefs('Binding [/c/haproxy.cfg:7] for a: cannot bind [0.0.0.0:9000] [::1:80]\n[/c/.haproxy.cfg.1.check:12]'),
  ).toEqual([
    'Binding ',
    '[/c/haproxy.cfg:7]',
    ' for a: cannot bind [0.0.0.0:9000] [::1:80]\n',
    '[/c/.haproxy.cfg.1.check:12]',
    '',
  ])
  expect(splitLineRefs('Configuration file is valid')).toEqual(['Configuration file is valid'])
})
