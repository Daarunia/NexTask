import { describe, expect, test } from 'vitest'
import { type FilterCriteria, hasCriteria, sameCriteria, savedFilterKey } from '@core/shared/savedFilter.helper'
import { planSavedFilterImport } from '@core/server/helpers/dataImport.helper'
import { toSavedFilter } from '@core/server/helpers/savedFilter.helper'

/**
 * Tests unitaires des filtres enregistrés, sans lancer l'app : comparaison des
 * critères, lecture de la base et import.
 */

/**
 * Critères vides, complétés par ceux du test.
 * @param changes Critères du test
 */
function criteria(changes: Partial<FilterCriteria> = {}): FilterCriteria {
  return { query: '', tagIds: [], statuses: [], priorities: [], ...changes }
}

describe('hasCriteria', () => {
  test('faux sans aucun critère, ou avec un texte sans mot', () => {
    expect(hasCriteria(criteria())).toBe(false)
    expect(hasCriteria(criteria({ query: '   ' }))).toBe(false)
  })

  test.each([
    { query: 'garage' },
    { tagIds: [1] },
    { statuses: ['overdue'] },
    { priorities: ['high'] },
  ] as Partial<FilterCriteria>[])('vrai avec %o', (changes) => {
    expect(hasCriteria(criteria(changes))).toBe(true)
  })
})

describe('sameCriteria', () => {
  test("ignore l'ordre des tags, états, priorités et mots, la casse et les accents", () => {
    const a = criteria({
      query: 'Réunion lundi',
      tagIds: [1, 2],
      statuses: ['overdue', 'today'],
      priorities: ['high', 'low'],
    })
    const b = criteria({
      query: ' lundi  reunion ',
      tagIds: [2, 1],
      statuses: ['today', 'overdue'],
      priorities: ['low', 'high'],
    })
    expect(sameCriteria(a, b)).toBe(true)
  })

  test.each([
    { query: 'autre' },
    { tagIds: [1, 2] },
    { tagIds: [] },
    { statuses: ['today'] },
    { priorities: ['low'] },
  ] as Partial<FilterCriteria>[])('distingue %o', (changes) => {
    const base = criteria({ query: 'texte', tagIds: [1], statuses: ['overdue'], priorities: ['high'] })
    expect(sameCriteria(base, { ...base, ...changes })).toBe(false)
  })
})

test('savedFilterKey ignore la casse', () => {
  expect(savedFilterKey('En Retard')).toBe(savedFilterKey('en retard'))
})

test('toSavedFilter lit les listes de la base et écarte une valeur inconnue', () => {
  const row = {
    id: 3,
    name: 'Travail',
    nameKey: 'travail',
    position: 1,
    query: '',
    statuses: 'today,overdue,disparu',
    priorities: '',
    createdAt: new Date(),
    tags: [{ id: 4 }],
  }
  expect(toSavedFilter(row)).toEqual({
    id: 3,
    name: 'Travail',
    position: 1,
    criteria: { query: '', tagIds: [4], statuses: ['overdue', 'today'], priorities: [] },
  })
})

describe('planSavedFilterImport', () => {
  test('sans filtres (export antérieur), rien à créer', () => {
    expect(planSavedFilterImport(undefined, [1])).toEqual({ filters: [], problems: [] })
  })

  test("renumérote dans l'ordre des positions et retire les critères inconnus", () => {
    const { filters, problems } = planSavedFilterImport(
      [
        { name: ' Second ', position: 5, criteria: { query: ' café ' } },
        {
          name: 'Premier',
          position: 2,
          criteria: { tagIds: [1, 1, 99], statuses: ['overdue', 'inconnu'], priorities: ['high', 'none'] },
        },
      ],
      [1, 2],
    )

    expect(problems).toEqual([])
    expect(filters).toEqual([
      {
        name: 'Premier',
        nameKey: 'premier',
        position: 0,
        query: '',
        statuses: 'overdue',
        priorities: 'high',
        tagIds: [1],
      },
      { name: 'Second', nameKey: 'second', position: 1, query: 'café', statuses: '', priorities: '', tagIds: [] },
    ])
  })

  test('ne garde que le premier filtre de même nom, casse mise à part, et le signale', () => {
    const { filters, problems } = planSavedFilterImport(
      [
        { name: 'Travail', criteria: { query: 'a' } },
        { name: 'TRAVAIL', criteria: { query: 'b' } },
      ],
      [],
    )
    expect(filters.map((filter) => filter.query)).toEqual(['a'])
    expect(problems).toEqual([{ code: 'duplicateSavedFilterName', params: { name: 'TRAVAIL' } }])
  })
})
