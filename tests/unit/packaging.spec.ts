import fs from 'node:fs'
import path from 'node:path'
import { expect, test } from 'vitest'
import builderConfig from '../../electron-builder.json'
import clientBuilderConfig from '../../electron-builder.client.json'
import { SUPPORTED_LOCALES } from '@core/shared/settings.constants'

/**
 * Garde-fou des installateurs (NexTask et NexTask Client) : `electronLanguages` retire les langues de
 * Chromium absentes de sa liste. Une langue de l'app oubliée laisserait en
 * anglais les textes affichés par Chromium lui-même.
 */
test.each(SUPPORTED_LOCALES)('l’installateur garde la langue %s de Chromium', (locale) => {
  expect(builderConfig.electronLanguages).toContain(locale)
  expect(clientBuilderConfig.electronLanguages).toContain(locale)
})

/**
 * Le renderer sert aussi hors d'Electron : seul son journal desktop en importe
 * un paquet, chargé par le point d'entrée de l'app (src/renderer/main.ts).
 */
test('seul desktopLogger.ts importe un paquet electron dans le renderer', () => {
  const importers = fs
    .readdirSync('src/renderer', { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.(ts|vue)$/.test(file))
    .filter((file) =>
      /(?:\bfrom|\bimport)\s*\(?\s*['"]electron(?:[-/][^'"]*)?['"]/.test(
        fs.readFileSync(path.join('src/renderer', file), 'utf8'),
      ),
    )
  expect(importers).toEqual(['desktopLogger.ts'])
})
