import { describe, expect, test } from 'vitest'
import {
  dueOffsetDays,
  dueState,
  isDueBeforeStart,
  isDueDate,
  isOverdue,
  movedDueDate,
  occurrenceDueDate,
  shiftDayKey,
  startState,
} from '@core/shared/dueDate.helper'
import { quickDueDate, sortByDueDate } from '../../src/renderer/utils/dueDate.helper'

/**
 * Tests unitaires de l'échéance des tâches : jours valides, règle de retard,
 * décalage avec la date de début, écart gardé par les séries, tri d'une colonne.
 * Les filtres sont couverts par search.spec.ts, les outils MCP par mcp/.
 */

/**
 * Date locale, mois de 1 à 12.
 */
function local(year: number, month: number, day: number, hours = 9, minutes = 0): Date {
  return new Date(year, month - 1, day, hours, minutes)
}

// Jeudi 15 octobre 2026, 14 h 30, heure de Paris (cf. vitest.config.ts)
const NOW = local(2026, 10, 15, 14, 30)

describe('isDueDate', () => {
  test.each<[string, boolean]>([
    ['2026-10-15', true],
    ['2028-02-29', true],
    ['2026-02-29', false],
    ['2026-02-30', false],
    ['2026-13-01', false],
    ['2026-00-10', false],
    ['0026-10-15', false],
    ['2026-1-5', false],
    ['2026-10-15T00:00', false],
    ['', false],
  ])('%s → %s', (value, expected) => {
    expect(isDueDate(value)).toBe(expected)
  })
})

describe('isOverdue', () => {
  test('sans échéance, dès le lendemain de la date de début', () => {
    expect(isOverdue({ startDate: local(2026, 10, 14, 23) }, NOW)).toBe(true)
    expect(isOverdue({ startDate: local(2026, 10, 15, 8), dueDate: null }, NOW)).toBe(false)
    expect(isOverdue({ startDate: local(2026, 10, 14).toISOString() }, NOW)).toBe(true)
  })

  test('avec une échéance, seulement une fois ce jour terminé', () => {
    const task = { startDate: local(2026, 10, 1), dueDate: '2026-10-15' }
    expect(isOverdue(task, NOW)).toBe(false)
    expect(isOverdue(task, local(2026, 10, 15, 23, 59))).toBe(false)
    expect(isOverdue(task, local(2026, 10, 16, 0))).toBe(true)
    expect(isOverdue({ dueDate: '2026-10-14' }, NOW)).toBe(true)
  })

  test('jamais sans aucune date', () => {
    expect(isOverdue({}, NOW)).toBe(false)
    expect(isOverdue({ startDate: null, dueDate: null }, NOW)).toBe(false)
  })
})

test('dueState place l’échéance par rapport à aujourd’hui', () => {
  expect(dueState('2026-10-14', NOW)).toBe('past')
  expect(dueState('2026-10-15', NOW)).toBe('today')
  expect(dueState('2026-10-16', NOW)).toBe('future')
})

test('startState ne marque un début passé en retard que sans échéance', () => {
  const past = local(2026, 10, 14)
  expect(startState({ startDate: past }, NOW)).toBe('past')
  expect(startState({ startDate: past, dueDate: '2026-10-20' }, NOW)).toBe('started')
  expect(startState({ startDate: NOW, dueDate: '2026-10-20' }, NOW)).toBe('today')
  expect(startState({ dueDate: '2026-10-20' }, NOW)).toBeNull()
})

describe('shiftDayKey', () => {
  test.each<[string, number, string]>([
    ['2026-01-31', 1, '2026-02-01'],
    ['2028-02-28', 1, '2028-02-29'],
    ['2026-03-01', -1, '2026-02-28'],
    ['2026-12-31', 1, '2027-01-01'],
    ['2026-03-28', 2, '2026-03-30'], // passage à l'heure d'été le 29
    ['2026-10-24', 2, '2026-10-26'], // passage à l'heure d'hiver le 25
    ['9999-12-30', 5, '9999-12-31'],
  ])('%s, %i jour(s) → %s', (key, days, expected) => {
    expect(shiftDayKey(key, days)).toBe(expected)
  })
})

describe('échéance et date de début', () => {
  test('le même jour est accepté, quelle que soit l’heure', () => {
    expect(isDueBeforeStart(local(2026, 10, 15, 23, 59), '2026-10-15')).toBe(false)
    expect(isDueBeforeStart(local(2026, 10, 16, 0), '2026-10-15')).toBe(true)
    expect(isDueBeforeStart(null, '2026-10-15')).toBe(false)
    expect(isDueBeforeStart(NOW, null)).toBe(false)
  })

  test('un début qui ne dépasse pas l’échéance la laisse en place', () => {
    expect(movedDueDate('2026-10-20', NOW, local(2026, 10, 20, 23))).toBe('2026-10-20')
    expect(movedDueDate('2026-10-20', NOW, local(2026, 10, 1))).toBe('2026-10-20')
  })

  test('au-delà, l’échéance se décale du même nombre de jours', () => {
    expect(movedDueDate('2026-10-17', NOW, local(2026, 10, 18))).toBe('2026-10-20')
    // Changement d'heure du 25 octobre entre les deux dates
    expect(movedDueDate('2026-10-24', local(2026, 10, 24, 23), local(2026, 10, 26, 0))).toBe('2026-10-26')
    expect(movedDueDate('2026-01-31', local(2026, 1, 30), local(2026, 2, 1))).toBe('2026-02-02')
  })

  test('sans début précédent, ou avec un début déjà après l’échéance, elle ne précède pas le nouveau début', () => {
    expect(movedDueDate('2026-10-17', null, local(2026, 10, 18))).toBe('2026-10-18')
    expect(movedDueDate('2026-10-10', local(2026, 10, 12), local(2026, 10, 14))).toBe('2026-10-14')
  })
})

describe('écart gardé par une série', () => {
  test('en jours du calendrier, null s’il manque une date', () => {
    expect(dueOffsetDays(local(2026, 10, 15, 23), '2026-10-15')).toBe(0)
    expect(dueOffsetDays(local(2026, 10, 24, 23), '2026-10-26')).toBe(2)
    expect(dueOffsetDays(local(2026, 3, 28, 0), '2026-03-30')).toBe(2)
    expect(dueOffsetDays(null, '2026-10-15')).toBeNull()
    expect(dueOffsetDays(NOW, null)).toBeNull()
  })

  test('chaque occurrence retrouve cet écart', () => {
    expect(occurrenceDueDate(local(2026, 1, 30, 23), 2)).toBe('2026-02-01')
    expect(occurrenceDueDate(local(2026, 10, 24, 23), 1)).toBe('2026-10-25')
    expect(occurrenceDueDate(NOW, 0)).toBe('2026-10-15')
    expect(occurrenceDueDate(NOW, null)).toBeNull()
  })
})

describe('sortByDueDate', () => {
  test('la plus proche en premier, sans échéance à la fin, ordre gardé à égalité', () => {
    const tasks = [
      { id: 1 },
      { id: 2, dueDate: '2026-11-01' },
      { id: 3, dueDate: null },
      { id: 4, dueDate: '2026-10-20' },
      { id: 5, dueDate: '2026-11-01' },
      { id: 6 },
    ]
    expect(sortByDueDate(tasks).map((task) => task.id)).toEqual([4, 2, 5, 1, 3, 6])
    expect(tasks.map((task) => task.id)).toEqual([1, 2, 3, 4, 5, 6])
  })
})

test('quickDueDate propose les mêmes jours que la date de début', () => {
  expect(quickDueDate('today', NOW)).toBe('2026-10-15')
  expect(quickDueDate('tomorrow', NOW)).toBe('2026-10-16')
  expect(quickDueDate('nextMonday', NOW)).toBe('2026-10-19')
})
