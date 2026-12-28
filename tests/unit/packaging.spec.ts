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
