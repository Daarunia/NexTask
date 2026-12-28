import { describe, expect, test, vi } from 'vitest'
import type { Task } from '../../src/renderer/types/task.types'

/**
 * Tests unitaires des fonctions pures du tableau Kanban, sorties de Kanban.vue
 * dans ses composables : ordre des cartes et des colonnes, déplacement au
 * clavier, colonnes repliées, raccourci N, vue filtrée et compteurs, archivage
 * d'une colonne, tâche demandée sur un autre tableau.
 *
 * Les composables importent les stores : l'API, le journal et le thème sont
 * simulés comme pour les tests des stores.
 */

vi.hoisted(() => {
  Object.assign(globalThis, {
    settings: { set: async () => undefined, getAll: () => ({}), reset: () => undefined },
    matchMedia: () => ({ matches: true, addEventListener: () => undefined }),
  })
})

vi.mock('../../src/renderer/utils/api.helper', () => ({ api: {}, httpStatus: () => undefined }))
vi.mock('../../src/renderer/utils/logger', () => {
  const log = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
  return { getLogger: () => log }
})
vi.mock('../../src/renderer/utils/theme.helper', () => ({ applyTheme: vi.fn() }))

const { keyMoveTarget, placeIndex, reorderByIds, sortStagesByPosition, stageOrderChanges } =
  await import('../../src/renderer/utils/boardOrder.helper')
const { collapsedIdsAfter } = await import('../../src/renderer/utils/stageCollapse.helper')
const { isNewTaskKey, newTaskStageId } = await import('../../src/renderer/utils/boardShortcuts.helper')
const { isOnOtherBoard } = await import('../../src/renderer/utils/boardSync.helper')
const { isFilterEmpty, stageCountLabel, visibleTaskLists } =
  await import('../../src/renderer/utils/boardVisibility.helper')
const { archivedPlaces } = await import('../../src/renderer/utils/stageActions.helper')

/**
 * Tâche minimale.
 * @param id Id
 * @param stageId Colonne enregistrée
 * @param position Position enregistrée
 */
function task(id: number, stageId = 1, position = 0): Task {
  return { id, stageId, position, title: `T${id}`, version: '1.0.0', description: '', isHistorized: false }
}

describe('placeIndex', () => {
  test('haut et bas de la colonne', () => {
    expect(placeIndex('top', 3)).toBe(0)
    expect(placeIndex('bottom', 3)).toBe(3)
  })

  test('index borné à la longueur de la colonne', () => {
    expect(placeIndex(1, 3)).toBe(1)
    expect(placeIndex(7, 3)).toBe(3)
  })
})

describe('reorderByIds', () => {
  test("remet l'ordre enregistré", () => {
    const list = [task(3), task(1), task(2)]
    expect(reorderByIds(list, [1, 2, 3]).map((t) => t.id)).toEqual([1, 2, 3])
  })

  test('les cartes arrivées depuis restent en bas, celles parties sont ignorées', () => {
    const list = [task(2), task(9), task(1)]
    expect(reorderByIds(list, [1, 5, 2]).map((t) => t.id)).toEqual([1, 2, 9])
  })
})

describe('keyMoveTarget', () => {
  const columns = [1, 2, 3]

  test("monte ou descend d'un cran dans la colonne", () => {
    expect(keyMoveTarget({ stageId: 2, index: 1, count: 3 }, 'up', columns, false)).toEqual({ stageId: 2, place: 0 })
    expect(keyMoveTarget({ stageId: 2, index: 1, count: 3 }, 'down', columns, false)).toEqual({ stageId: 2, place: 2 })
  })

  test('ne sort pas de la colonne par le haut ou le bas', () => {
    expect(keyMoveTarget({ stageId: 2, index: 0, count: 3 }, 'up', columns, false)).toBeNull()
    expect(keyMoveTarget({ stageId: 2, index: 2, count: 3 }, 'down', columns, false)).toBeNull()
  })

  test('pas de déplacement vertical sous filtre', () => {
    expect(keyMoveTarget({ stageId: 2, index: 1, count: 3 }, 'up', columns, true)).toBeNull()
  })

  test('passe dans la colonne voisine, à la même hauteur', () => {
    expect(keyMoveTarget({ stageId: 2, index: 1, count: 3 }, 'left', columns, false)).toEqual({ stageId: 1, place: 1 })
    expect(keyMoveTarget({ stageId: 2, index: 1, count: 3 }, 'right', columns, false)).toEqual({ stageId: 3, place: 1 })
  })

  test('en bas de la colonne voisine sous filtre', () => {
    expect(keyMoveTarget({ stageId: 2, index: 1, count: 3 }, 'right', columns, true)).toEqual({
      stageId: 3,
      place: 'bottom',
    })
  })

  test('aucune colonne au-delà des bords', () => {
    expect(keyMoveTarget({ stageId: 1, index: 0, count: 1 }, 'left', columns, false)).toBeNull()
    expect(keyMoveTarget({ stageId: 3, index: 0, count: 1 }, 'right', columns, false)).toBeNull()
  })
})

describe('ordre des colonnes', () => {
  test('stageOrderChanges ne garde que les colonnes déplacées, avec leur nouvelle position', () => {
    const stages = [
      { id: 2, position: 1 },
      { id: 1, position: 0 },
      { id: 3, position: 2 },
    ]
    expect(stageOrderChanges(stages)).toEqual([
      { stage: stages[0], position: 0 },
      { stage: stages[1], position: 1 },
    ])
  })

  test('sortStagesByPosition trie une copie', () => {
    const stages = [{ position: 2 }, { position: 0 }, { position: 1 }]
    const sorted = sortStagesByPosition(stages)
    expect(sorted.map((s) => s.position)).toEqual([0, 1, 2])
    expect(stages.map((s) => s.position)).toEqual([2, 0, 1])
  })
})

describe('collapsedIdsAfter', () => {
  const existing = new Set([1, 2, 3])

  test('ajoute la colonne repliée, une seule fois', () => {
    expect(collapsedIdsAfter([1], existing, 2, true)).toEqual([1, 2])
    expect(collapsedIdsAfter([2], existing, 2, true)).toEqual([2])
  })

  test('retire la colonne dépliée', () => {
    expect(collapsedIdsAfter([1, 2], existing, 2, false)).toEqual([1])
  })

  test('oublie les colonnes supprimées depuis', () => {
    expect(collapsedIdsAfter([1, 8, 9], existing, 3, true)).toEqual([1, 3])
  })
})

describe('raccourci N', () => {
  const keyEvent = (key: string, extra: Partial<KeyboardEvent> = {}) => ({
    key,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    repeat: false,
    ...extra,
  })

  test('N ou n seule, sans modificateur ni répétition', () => {
    expect(isNewTaskKey(keyEvent('n'))).toBe(true)
    expect(isNewTaskKey(keyEvent('N'))).toBe(true)
    expect(isNewTaskKey(keyEvent('m'))).toBe(false)
    expect(isNewTaskKey(keyEvent('n', { ctrlKey: true }))).toBe(false)
    expect(isNewTaskKey(keyEvent('n', { metaKey: true }))).toBe(false)
    expect(isNewTaskKey(keyEvent('n', { altKey: true }))).toBe(false)
    expect(isNewTaskKey(keyEvent('n', { repeat: true }))).toBe(false)
  })

  const collapsed = new Set([1])
  const isCollapsed = (id: number) => collapsed.has(id)

  test('colonne du focus, sinon la première colonne dépliée', () => {
    expect(newTaskStageId(3, [1, 2, 3], isCollapsed)).toBe(3)
    expect(newTaskStageId(null, [1, 2, 3], isCollapsed)).toBe(2)
  })

  test('aucune colonne si celle du focus est repliée, ou si toutes le sont', () => {
    expect(newTaskStageId(1, [1, 2], isCollapsed)).toBeNull()
    expect(newTaskStageId(null, [1], isCollapsed)).toBeNull()
  })
})

describe('vue filtrée', () => {
  const lists = new Map([
    [1, [task(1), task(2)]],
    [2, [task(3)]],
  ])

  test('sans filtre, les colonnes complètes elles-mêmes', () => {
    expect(visibleTaskLists(lists, false, () => false)).toBe(lists)
  })

  test('avec un filtre, des copies filtrées', () => {
    const visible = visibleTaskLists(lists, true, (t) => t.id !== 2)
    expect(visible).not.toBe(lists)
    expect(visible.get(1)?.map((t) => t.id)).toEqual([1])
    expect(visible.get(2)?.map((t) => t.id)).toEqual([3])
    expect(lists.get(1)).toHaveLength(2)
  })

  test('isFilterEmpty seulement sous filtre, sans aucune carte visible', () => {
    const empty = visibleTaskLists(lists, true, () => false)
    expect(isFilterEmpty(empty, true)).toBe(true)
    expect(isFilterEmpty(lists, true)).toBe(false)
    expect(isFilterEmpty(new Map(), false)).toBe(false)
  })

  test('compteur sur le total sous filtre', () => {
    expect(stageCountLabel(2, 5, false)).toBe('2')
    expect(stageCountLabel(2, 5, true)).toBe('2/5')
  })
})

describe('archivedPlaces', () => {
  test('places enregistrées, par position', () => {
    expect(archivedPlaces(4, [task(1, 4, 2), task(2, 4, 0), task(3, 4, 1)])).toEqual([
      { id: 2, place: { stageId: 4, position: 0 } },
      { id: 3, place: { stageId: 4, position: 1 } },
      { id: 1, place: { stageId: 4, position: 2 } },
    ])
  })
})

describe('isOnOtherBoard', () => {
  const tasks = [
    { id: 1, boardId: 10 },
    { id: 2, boardId: 20 },
    { id: 3, boardId: null },
  ]

  test("vrai seulement pour une tâche active d'un autre tableau", () => {
    expect(isOnOtherBoard(tasks, 2, 10)).toBe(true)
    expect(isOnOtherBoard(tasks, 1, 10)).toBe(false)
    expect(isOnOtherBoard(tasks, 3, 10)).toBe(false)
    expect(isOnOtherBoard(tasks, 9, 10)).toBe(false)
  })
})
