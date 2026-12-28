import { describe, expect, test, vi } from 'vitest'
import { appSettings, configureCore, coreRuntime, currentLocale, t, translate, type CoreRuntime } from '@core/runtime'
import { setLocaleProvider } from '@core/i18n'
import { prisma } from '@core/server/prismaClient'
import { taskCreationProblem } from '@core/server/helpers/taskCreate.helper'
import { DUE_BEFORE_START } from '@core/server/helpers/task.helper'
import { DEFAULT_SETTINGS, type Locale } from '@core/shared/settings.constants'
import type { RecurrenceInput } from '@core/shared/recurrence.constants'

/**
 * Tests unitaires de l'environnement de core (runtime.ts), fourni par l'hôte au
 * démarrage : core s'importe sans Electron ni main, ne lit rien avant d'être
 * configuré, puis passe par l'environnement branché pour ses réglages. La langue
 * de ses textes se branche à part (i18n.ts). Les helpers des routes de tâches,
 * qui en dépendent, s'importent donc hors de l'app.
 */

/**
 * Environnement de test : réglages par défaut, sans base réelle.
 * @param overrides Champs remplacés
 */
function testRuntime(overrides: Partial<CoreRuntime> = {}): CoreRuntime {
  return {
    appVersion: '9.9.9',
    isDev: false,
    isTest: true,
    paths: { database: 'test.db', customDatabase: false, migrations: 'm', seeds: 's', backups: 'b' },
    settings: {
      get: (key) => DEFAULT_SETTINGS[key],
      all: () => DEFAULT_SETTINGS,
    },
    staticAsset: () => undefined,
    ...overrides,
  }
}

describe('avant configureCore', () => {
  test("coreRuntime refuse d'être lu", () => {
    expect(() => coreRuntime()).toThrow(/configureCore/)
    expect(() => appSettings.get('newTaskPosition')).toThrow(/configureCore/)
  })

  test("le client Prisma s'importe sans base, et ne se crée qu'au premier accès", () => {
    expect(() => prisma.task).toThrow(/configureCore/)
  })

  test('t refuse de traduire sans langue branchée', () => {
    expect(() => t('boards.defaultName')).toThrow(/setLocaleProvider\(\)/)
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

  test('le client Prisma est créé à la demande, et ses méthodes gardent leur this', async () => {
    configureCore(testRuntime({ paths: { ...testRuntime().paths, database: ':memory:' } }))
    expect(typeof prisma.task.findMany).toBe('function')
    const disconnect = prisma.$disconnect
    await expect(disconnect()).resolves.toBeUndefined()
  })

  test('t traduit dans la langue active, relue à chaque appel, translate dans la langue demandée', () => {
    let locale: Locale = 'fr'
    setLocaleProvider(() => locale)
    expect(t('boards.defaultStages.todo')).toBe('A faire')

    locale = 'en'
    expect(currentLocale()).toBe('en')
    expect(t('boards.defaultStages.todo')).toBe('To do')
    expect(translate('fr', 'checklists.copyName', { name: 'Courses' })).toBe('Courses (copie)')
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
