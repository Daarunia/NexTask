import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { RELEASE_NOTES, stampNextRelease } from '../../scripts/private/releaseNotes.ts'

/**
 * Tests unitaires des notes de version du site : numéro et date posés par la release,
 * et mêmes versions dans les deux langues.
 */
const DATE = new Date(2027, 0, 1, 12)

describe('stampNextRelease', () => {
  const next = '# Notes\n\n## Prochaine version · Priorités {#next}\n\nExplication.\n\n## 1.16 · Avant {#v1.16.0}\n'

  it('remplace la prochaine version par son numéro et sa date', () => {
    expect(stampNextRelease(next, '1.17.0', DATE, 'fr')).toBe(
      '# Notes\n\n## 1.17 · Priorités {#v1.17.0}\n\n_1er janvier 2027_\n\nExplication.\n\n## 1.16 · Avant {#v1.16.0}\n',
    )
    expect(stampNextRelease(next, '2.0.0', DATE, 'en')).toContain('## 2.0 · Priorités {#v2.0.0}\n\n_January 1, 2027_\n')
  })

  it('refuse une release sans explication', () => {
    expect(() => stampNextRelease('## 1.16 · Avant {#v1.16.0}\n', '1.17.0', DATE, 'fr')).toThrow('1.17.0')
  })
})

describe('notes de version du site', () => {
  const anchors = RELEASE_NOTES.map(({ file }) =>
    [...readFileSync(file, 'utf8').matchAll(/^#{2,3} .*\{#(.+)\}$/gm)].map((match) => match[1]),
  )

  it('liste les mêmes versions en anglais et en français', () => {
    expect(anchors[0]).toContain('v1.0.0')
    expect(anchors[1]).toEqual(anchors[0])
  })
})
