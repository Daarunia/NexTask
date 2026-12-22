import { expect, test } from 'vitest'
import builderConfig from '../../electron-builder.json'
import { SUPPORTED_LOCALES } from '@core/shared/settings.constants'

/**
 * Garde-fou de l'installateur : `electronLanguages` retire les langues de
 * Chromium absentes de sa liste. Une langue de l'app oubliée laisserait en
 * anglais les textes affichés par Chromium lui-même.
 */
test.each(SUPPORTED_LOCALES)('l’installateur garde la langue %s de Chromium', (locale) => {
  expect(builderConfig.electronLanguages).toContain(locale)
})
