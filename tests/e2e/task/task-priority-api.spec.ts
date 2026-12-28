import type { APIRequestContext } from '@playwright/test'
import type { TaskPriority } from '@core/shared/task.constants'
import { test, expect } from '../../fixtures/test'
import { API } from '../../helpers/api.helper'
import {
  createRecurringTask,
  DAILY,
  getTask,
  localDate,
  plusMinutes,
  runRecurrences,
  seriesTasks,
  stageIds,
  type RecurringTask,
} from '../../helpers/recurrence.helper'

/**
 * Tests E2E de la priorité des tâches côté serveur : valeur par défaut et
 * valeurs refusées, duplication, report sur les occurrences d'une série,
 * export et import (fichiers antérieurs aux priorités compris).
 *
 * Isolation : base et paramètres remis à zéro avant chaque test (fixture `cleanState`).
 */

// API pure : pas de rechargement de la page après le reset
test.use({ ui: false })

/**
 * Envoie POST /tasks dans la colonne « A faire ».
 * @param request Contexte de requête Playwright
 * @param title Titre
 * @param extra Champs en plus du corps
 */
async function postTask(request: APIRequestContext, title: string, extra: Record<string, unknown> = {}) {
  const stageId = (await stageIds(request))['A faire']
  return request.post(`${API}/tasks`, {
    data: { stageId, position: 0, title, version: '1.5.0', description: '', ...extra },
  })
}

/**
 * Crée une tâche, et la renvoie.
 * @param request Contexte de requête Playwright
 * @param title Titre
 * @param priority Priorité, non envoyée par défaut
 */
async function createTask(request: APIRequestContext, title: string, priority?: TaskPriority): Promise<RecurringTask> {
  const res = await postTask(request, title, priority ? { priority } : {})
  expect(res.ok(), await res.text()).toBeTruthy()
  return (await res.json()) as RecurringTask
}

test.describe('Validation', () => {
  test('aucune priorité par défaut, celle envoyée est enregistrée', async ({ page }) => {
    const plain = await createTask(page.request, 'Sans')
    expect(plain.priority).toBe('none')

    const high = await createTask(page.request, 'Avec', 'high')
    expect(high.priority).toBe('high')
    expect((await getTask(page.request, high.id)).priority).toBe('high')
  })

  test('PATCH change la priorité, et la garde quand elle n’est pas envoyée', async ({ page }) => {
    const task = await createTask(page.request, 'Modifiée', 'low')

    const changed = await page.request.patch(`${API}/tasks/${task.id}`, { data: { priority: 'medium' } })
    expect(changed.ok(), await changed.text()).toBeTruthy()
    expect(await changed.json()).toMatchObject({ priority: 'medium', title: 'Modifiée' })

    await page.request.patch(`${API}/tasks/${task.id}`, { data: { title: 'Renommée' } })
    expect(await getTask(page.request, task.id)).toMatchObject({ priority: 'medium', title: 'Renommée' })
  })

  test('400 pour une priorité inconnue, à la création, à la modification et en lot', async ({ page }) => {
    expect((await postTask(page.request, 'Refusée', { priority: 'urgent' })).status()).toBe(400)

    const task = await createTask(page.request, 'Intacte', 'low')
    const patched = await page.request.patch(`${API}/tasks/${task.id}`, { data: { priority: 'urgent' } })
    expect(patched.status()).toBe(400)
    const batch = await page.request.patch(`${API}/tasks/batch`, { data: [{ id: task.id, priority: 'urgent' }] })
    expect(batch.status()).toBe(400)

    expect((await getTask(page.request, task.id)).priority).toBe('low')
  })
})

test('la copie d’une tâche garde sa priorité', async ({ page }) => {
  const task = await createTask(page.request, 'Source', 'high')

  const res = await page.request.post(`${API}/tasks/${task.id}/duplicate`, { data: { title: 'Copie' } })
  expect(res.ok(), await res.text()).toBeTruthy()
  expect(await res.json()).toMatchObject({ priority: 'high' })
})

test('les occurrences reprennent la priorité du modèle, modifié ou non avec la tâche', async ({ page }) => {
  const origin = await createRecurringTask(page.request, {
    title: 'Série',
    startDate: localDate(1),
    recurrence: DAILY,
    priority: 'low',
  })

  // Sans report : le modèle garde l'ancienne priorité
  await page.request.patch(`${API}/tasks/${origin.id}`, { data: { priority: 'high', applyToSeries: false } })
  await runRecurrences(page.request, plusMinutes(localDate(2), 1))

  // Avec report (par défaut) : priorité reprise par les prochaines
  await page.request.patch(`${API}/tasks/${origin.id}`, { data: { priority: 'medium' } })
  await runRecurrences(page.request, plusMinutes(localDate(3), 1))

  const tasks = await seriesTasks(page.request, origin.recurrenceId!)
  expect(tasks.map((task) => task.priority)).toEqual(['medium', 'low', 'medium'])
})

test.describe('Export et import', () => {
  test('la priorité des tâches et des séries fait l’aller-retour', async ({ page }) => {
    const origin = await createRecurringTask(page.request, {
      title: 'Exportée',
      startDate: localDate(1),
      recurrence: DAILY,
      priority: 'high',
    })
    const exported = await (await page.request.get(`${API}/data/export`)).json()
    expect(exported.tasks[0].priority).toBe('high')
    expect(exported.recurrences[0].priority).toBe('high')

    const res = await page.request.post(`${API}/data/import`, { data: exported })
    expect(res.ok(), await res.text()).toBeTruthy()
    await runRecurrences(page.request, plusMinutes(localDate(2), 1))
    const tasks = await seriesTasks(page.request, origin.recurrenceId!)
    expect(tasks.map((task) => task.priority)).toEqual(['high', 'high'])
  })

  test('un export antérieur aux priorités s’importe sans priorité', async ({ page }) => {
    const origin = await createRecurringTask(page.request, {
      title: 'Ancienne',
      startDate: localDate(1),
      recurrence: DAILY,
      priority: 'high',
    })
    const exported = await (await page.request.get(`${API}/data/export`)).json()
    const withoutPriority = ({ priority: _priority, ...rest }: Record<string, unknown>) => rest
    const older = {
      ...exported,
      tasks: exported.tasks.map(withoutPriority),
      recurrences: exported.recurrences.map(withoutPriority),
    }

    const res = await page.request.post(`${API}/data/import`, { data: older })
    expect(res.ok(), await res.text()).toBeTruthy()
    await runRecurrences(page.request, plusMinutes(localDate(2), 1))
    const tasks = await seriesTasks(page.request, origin.recurrenceId!)
    expect(tasks.map((task) => task.priority)).toEqual(['none', 'none'])
  })

  test('400 pour une priorité inconnue, sans toucher aux données', async ({ page }) => {
    const task = await createTask(page.request, 'Gardée', 'low')
    const exported = await (await page.request.get(`${API}/data/export`)).json()
    exported.tasks[0].priority = 'urgent'

    expect((await page.request.post(`${API}/data/import`, { data: exported })).status()).toBe(400)
    expect((await getTask(page.request, task.id)).priority).toBe('low')
  })
})
