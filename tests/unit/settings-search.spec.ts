import { describe, expect, it } from 'vitest'
import { settingsTextMatches } from '../../src/renderer/utils/settingsSearch.helper'

/**
 * Tests unitaires de la correspondance de la recherche des Paramètres.
 */
describe('settingsTextMatches', () => {
  it('correspond à tout pour une recherche vide ou blanche', () => {
    expect(settingsTextMatches('', 'Langue')).toBe(true)
    expect(settingsTextMatches('   ', 'Langue')).toBe(true)
  })

  it('ignore la casse et les accents', () => {
    expect(settingsTextMatches('APPARENCE', 'Apparence')).toBe(true)
    expect(settingsTextMatches('recurrentes', 'Tâches récurrentes')).toBe(true)
  })

  it('cherche chaque mot dans le libellé et la description réunis', () => {
    expect(settingsTextMatches('version défaut', 'Versions', 'Version par défaut des nouvelles tâches')).toBe(true)
    expect(settingsTextMatches('version couleur', 'Versions', 'Version par défaut')).toBe(false)
  })

  it('ignore les textes absents', () => {
    expect(settingsTextMatches('langue', 'Langue', undefined)).toBe(true)
    expect(settingsTextMatches('langue', undefined)).toBe(false)
  })
})
