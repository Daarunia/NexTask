import { describe, expect, test, vi } from 'vitest'
import { appSettings, configureCore, coreRuntime, currentLocale, t, translate, type CoreRuntime } from '@core/runtime'
import { prisma } from '@core/server/prismaClient'
import { taskCreationProblem } from '@core/server/helpers/taskCreate.helper'
import { DUE_BEFORE_START } from '@core/server/helpers/task.helper'
import { DEFAULT_SETTINGS } from '@core/shared/settings.constants'
import type { RecurrenceInput } from '@core/shared/recurrence.constants'

/**
 * Tests unitaires de l'environnement de core (runtime.ts), fourni par l'hôte au
 * démarrage : core s'importe sans Electron ni main, ne lit rien avant d'être
 * configuré, puis passe par l'environnement branché pour ses paramètres et ses
 * textes. Les helpers des routes de tâches, qui en dépendent, s'importent donc
 * hors de l'app.
 */

/**
 * Environnement de test : paramètres par défaut, textes rendus sous la forme
 * `langue:clé` suivie des paramètres.
 * @param overrides Champs remplacés
 */
function testRuntime(overrides: Partial<CoreRuntime> = {}): CoreRuntime {
  return {
    appVersion: '9.9.9',
    isDev: false,
    isTest: true,
    paths: { database: 'test.db', customDatabase: false, migrations: 'm', seeds: 's', backups: 'b' },
    server: { port: 0, rendererOrigin: null, staticAsset: () => undefined },
    settings: {
      get: (key) => DEFAULT_SETTINGS[key],
      all: () => DEFAULT_SETTINGS,
    },
    i18n: {
      locale: () => 'en',
      translate: (locale, key, params) => `${locale}:${key}${params ? JSON.stringify(params) : ''}`,
    },
    ...overrides,
  }
}

describe('avant configureCore', () => {
  test("coreRuntime refuse d'être lu", () => {
    expect(() => coreRuntime()).toThrow(/configureCore/)
    expect(() => appSettings.get('language')).toThrow(/configureCore/)
  })

  test("le client Prisma s'importe sans base, et ne se crée qu'au premier accès", () => {
    expect(() => prisma.task).toThrow(/configureCore/)
  })
})

describe('après configureCore', () => {
  test("rend l'environnement branché", () => {
    const runtime = testRuntime()
    configureCore(runtime)
    expect(coreRuntime()).toBe(runtime)
  })

  test("les paramètres sont lus au moment de l'appel", () => {
    const get = vi.fn(() => 'top' as const)
    configureCore(testRuntime({ settings: { get: get as never, all: () => DEFAULT_SETTINGS } }))

    expect(appSettings.get('newTaskPosition')).toBe('top')
    expect(get).toHaveBeenCalledWith('newTaskPosition')
    expect(appSettings.all()).toBe(DEFAULT_SETTINGS)
  })

  test('t traduit dans la langue active, translate dans la langue demandée', () => {
    configureCore(testRuntime())

    expect(currentLocale()).toBe('en')
    expect(t('boards.defaultName')).toBe('en:boards.defaultName')
    expect(t('checklists.copyName', { name: 'X' })).toBe('en:checklists.copyName{"name":"X"}')
    expect(translate('fr', 'boards.defaultStages.todo')).toBe('fr:boards.defaultStages.todo')
  })
})

describe('taskCreationProblem', () => {
  const start = new Date('2026-12-28T09:00:00')
  const weekly = { anchor: 'schedule', frequency: 'weekly', weekdays: [] } as unknown as RecurrenceInput

  test('refuse une échéance avant le jour de début', () => {
    expect(taskCreationProblem(start, '2026-12-27', undefined)).toBe(DUE_BEFORE_START)
  })

  test('refuse une règle de répétition incohérente', () => {
    expect(taskCreationProblem(null, null, weekly)).toBe('Une tâche récurrente doit avoir une date de début')
    expect(taskCreationProblem(start, null, weekly)).toBe('Choisis au moins un jour de la semaine')
  })

  test('accepte une tâche sans problème', () => {
    expect(taskCreationProblem(start, '2026-12-28', undefined)).toBeNull()
    expect(taskCreationProblem(null, null, undefined)).toBeNull()
  })
})
