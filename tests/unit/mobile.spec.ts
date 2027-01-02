import { beforeAll, describe, expect, test, vi } from 'vitest'
import type { Router } from 'vue-router'
import type { Task } from '../../src/renderer/types/task.types'
import { calendarDays, shiftPeriod, weekStart } from '../../src/mobile/utils/calendar'
import { MAX_REMINDERS, plannedReminders, reminderChanges } from '../../src/mobile/utils/reminders'
import { parentRoute } from '../../src/mobile/utils/backButton'

/** Helpers purs de l'app Android : rappels, calendrier, version, bouton retour. */

const NOW = new Date(2027, 0, 2, 12)

function task(id: number, fields: Partial<Task>): Task {
  return { id, title: `Tâche ${id}`, isHistorized: false, startDate: null, remindAt: null, ...fields } as Task
}

const at = (day: number, hour: number) => new Date(2027, 0, day, hour)

describe('plannedReminders', () => {
  test('tâches à venir seulement, de la plus proche à la plus lointaine', () => {
    const planned = plannedReminders(
      [
        task(1, { startDate: at(5, 9).toISOString() }),
        task(2, { startDate: at(1, 9).toISOString() }), // passée
        task(3, {}), // sans date
        task(4, { startDate: at(3, 9).toISOString(), isHistorized: true }),
        task(5, { startDate: at(3, 9).toISOString() }),
      ],
      NOW,
    )
    expect(planned.map(({ id }) => id)).toEqual([5, 1])
  })

  test('report fait ailleurs : sonne à l’heure reportée', () => {
    const [reminder] = plannedReminders(
      [task(1, { startDate: at(2, 9).toISOString(), remindAt: at(2, 14).toISOString() })],
      NOW,
    )
    expect(reminder.at).toEqual(at(2, 14))
  })

  test('les plus proches d’abord au-delà du maximum', () => {
    const tasks = Array.from({ length: MAX_REMINDERS + 20 }, (_, index) =>
      task(index + 1, { startDate: new Date(NOW.getTime() + (index + 1) * 60_000).toISOString() }),
    ).reverse()
    const planned = plannedReminders(tasks, NOW)
    expect(planned).toHaveLength(MAX_REMINDERS)
    expect(planned[0].id).toBe(1)
  })
})

test('reminderChanges : seuls les écarts sont annulés et programmés', () => {
  const same = { id: 1, title: 'Même', at: at(3, 9) }
  const moved = { id: 2, title: 'Déplacée', at: at(3, 9) }
  const removed = { id: 3, title: 'Retirée', at: at(3, 9) }
  const added = { id: 4, title: 'Ajoutée', at: at(3, 9) }
  const movedLater = { ...moved, at: at(4, 9) }
  expect(reminderChanges([same, moved, removed], [same, movedLater, added])).toEqual({
    cancel: [2, 3],
    schedule: [movedLater, added],
  })
})

describe('calendrier', () => {
  test('la semaine commence le lundi', () => {
    expect(weekStart(new Date(2027, 0, 3, 15))).toEqual(new Date(2026, 11, 28))
    expect(calendarDays(NOW, 'week')).toHaveLength(7)
  })

  test('le mois est couvert par des semaines entières', () => {
    const days = calendarDays(NOW, 'month')
    expect(days).toHaveLength(35)
    expect(days[0]).toEqual(new Date(2026, 11, 28))
    expect(days.at(-1)).toEqual(new Date(2027, 0, 31))
  })

  test('le changement d’heure ne décale aucun jour', () => {
    for (const day of calendarDays(new Date(2027, 2, 15), 'month')) expect(day.getHours()).toBe(0)
  })

  test('le 31 passe au dernier jour d’un mois plus court', () => {
    expect(shiftPeriod(new Date(2027, 0, 31), 'month', 1)).toEqual(new Date(2027, 1, 28))
    expect(shiftPeriod(new Date(2027, 0, 31), 'month', -1)).toEqual(new Date(2026, 11, 31))
    expect(shiftPeriod(new Date(2027, 0, 31), 'week', 1)).toEqual(new Date(2027, 1, 7))
  })
})

describe('isNewer', () => {
  let isNewer: (candidate: string, current: string) => boolean
  beforeAll(async () => {
    vi.stubGlobal('__APP_VERSION__', '1.0.0')
    ;({ isNewer } = await import('../../src/mobile/utils/release'))
  })

  test.each([
    ['v1.18.0', '1.17.9', true],
    ['v1.10.0', '1.9.0', true],
    ['v1.17.0', '1.17.0', false],
    ['v1.16.5', '1.17.0', false],
  ])('%s après %s : %s', (candidate, current, expected) => {
    expect(isNewer(candidate, current)).toBe(expected)
  })
})

describe('parentRoute', () => {
  const router = (name: string, params = {}) => ({ currentRoute: { value: { name, params } } }) as unknown as Router

  test.each([
    ['Home', {}, null],
    ['Planning', {}, { name: 'Home' }],
    ['Notes', { id: '3' }, { name: 'Notes' }],
    ['Settings', { id: 'tags' }, { name: 'Settings' }],
    ['Archives', {}, { name: 'Settings' }],
  ])('%s %o', (name, params, expected) => {
    expect(parentRoute(router(name, params))).toEqual(expected)
  })
})
