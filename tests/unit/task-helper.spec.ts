import { describe, expect, test, vi } from 'vitest'
import type { FastifyReply } from 'fastify'
import {
  duplicateData,
  rearmsReminder,
  replyWith,
  TaskFailure,
  taskListOrder,
  withArchiveDate,
} from '@core/server/helpers/task.helper'

/**
 * Tests unitaires des fonctions pures sorties des routes de tâches
 * (helpers/task.helper.ts) : tri de la liste, date d'archivage, réarmement du
 * rappel, données d'une copie et réponse d'un refus.
 */

const NOW = new Date('2026-12-28T10:00:00.000Z')

describe('taskListOrder', () => {
  test('archivées seules : de la plus récemment archivée à la plus ancienne', () => {
    expect(taskListOrder(true)).toEqual([{ historizationDate: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }])
  })

  test('sinon par colonne puis par position', () => {
    const byStage = [{ stageId: 'asc' }, { position: 'asc' }]
    expect(taskListOrder(false)).toEqual(byStage)
    expect(taskListOrder(undefined)).toEqual(byStage)
  })
})

describe('withArchiveDate', () => {
  test("date l'archivage de maintenant sans date fournie", () => {
    expect(withArchiveDate({ isHistorized: true }, false, NOW)).toEqual({ isHistorized: true, historizationDate: NOW })
  })

  test('garde la date fournie, ou une tâche déjà archivée', () => {
    const date = '2026-01-01T00:00:00.000Z'
    expect(withArchiveDate({ isHistorized: true, historizationDate: date }, false, NOW).historizationDate).toBe(date)
    expect(withArchiveDate({ isHistorized: true }, true, NOW)).toEqual({ isHistorized: true })
  })

  test('rien hors archivage', () => {
    const data = { isHistorized: false }
    expect(withArchiveDate(data, false, NOW)).toBe(data)
    expect(withArchiveDate({}, false, NOW)).toEqual({})
  })
})

describe('rearmsReminder', () => {
  test('début repoussé dans le futur', () => {
    expect(rearmsReminder({ startDate: '2026-12-29T10:00:00.000Z' }, NOW)).toBe(true)
    expect(rearmsReminder({ startDate: new Date('2026-12-29T10:00:00.000Z') }, NOW)).toBe(true)
  })

  test('début passé, retiré ou non envoyé', () => {
    expect(rearmsReminder({ startDate: '2026-12-27T10:00:00.000Z' }, NOW)).toBe(false)
    expect(rearmsReminder({ startDate: NOW.toISOString() }, NOW)).toBe(false)
    expect(rearmsReminder({ startDate: null }, NOW)).toBe(false)
    expect(rearmsReminder({}, NOW)).toBe(false)
  })
})

describe('duplicateData', () => {
  const source = {
    version: '1.2.0',
    description: 'Texte',
    priority: 'high',
    stageId: 3,
    boardId: 7,
    position: 4,
    startDate: new Date('2026-12-30T08:00:00.000Z'),
    dueDate: '2027-01-02',
    notifiedAt: new Date('2026-12-27T08:00:00.000Z'),
    tags: [{ id: 1 }, { id: 5 }],
  }

  test('copie sous l’originale, titre nettoyé, mêmes tags', () => {
    expect(duplicateData(source, '  Copie  ')).toEqual({
      title: 'Copie',
      version: '1.2.0',
      description: 'Texte',
      priority: 'high',
      stageId: 3,
      boardId: 7,
      position: 5,
      startDate: source.startDate,
      dueDate: '2027-01-02',
      notifiedAt: source.notifiedAt,
      tags: { connect: [{ id: 1 }, { id: 5 }] },
    })
  })

  test('ni série ni report de rappel', () => {
    const data = duplicateData(source, 'Copie')
    expect(data).not.toHaveProperty('recurrenceId')
    expect(data).not.toHaveProperty('remindAt')
  })
})

describe('replyWith', () => {
  test('renvoie le résultat tel quel', () => {
    const reply = { code: vi.fn() }
    const result = { id: 1 }
    expect(replyWith(reply as unknown as FastifyReply, result)).toBe(result)
    expect(reply.code).not.toHaveBeenCalled()
  })

  test('répond au refus avec son code et son message', () => {
    const reply = { code: vi.fn() }
    expect(replyWith(reply as unknown as FastifyReply, new TaskFailure(409, 'Refusé'))).toEqual({ error: 'Refusé' })
    expect(reply.code).toHaveBeenCalledWith(409)
  })
})
