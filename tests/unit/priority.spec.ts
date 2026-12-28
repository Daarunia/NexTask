import { describe, expect, test } from 'vitest'
import type { TaskPriority } from '@core/shared/task.constants'
import { hasPriority, sortByPriority } from '../../src/renderer/utils/priority.helper'

/**
 * Tests unitaires de la priorité des tâches du board : tri d'une colonne et
 * présence du repère. Le filtre par priorité est couvert par search.spec.ts.
 */

const task = (id: number, priority?: TaskPriority) => ({ id, priority })

describe('sortByPriority', () => {
  test('de la plus forte à la plus faible, les tâches sans priorité à la fin', () => {
    const tasks = [task(1, 'none'), task(2, 'low'), task(3, 'high'), task(4, 'medium')]
    expect(sortByPriority(tasks).map((t) => t.id)).toEqual([3, 4, 2, 1])
  })

  test('tri stable à priorité égale, une priorité absente valant « aucune »', () => {
    const tasks = [task(1), task(2, 'high'), task(3, 'none'), task(4, 'high'), task(5)]
    expect(sortByPriority(tasks).map((t) => t.id)).toEqual([2, 4, 1, 3, 5])
  })

  test('laisse la liste reçue intacte', () => {
    const tasks = [task(1, 'low'), task(2, 'high')]
    sortByPriority(tasks)
    expect(tasks.map((t) => t.id)).toEqual([1, 2])
  })
})

describe('hasPriority', () => {
  test.each<[TaskPriority | undefined, boolean]>([
    ['low', true],
    ['medium', true],
    ['high', true],
    ['none', false],
    [undefined, false],
  ])('%s → %s', (priority, expected) => {
    expect(hasPriority(task(1, priority))).toBe(expected)
  })
})
