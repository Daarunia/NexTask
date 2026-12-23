import type { APIRequestContext } from '@playwright/test'
import { dayKey } from '@core/shared/day.helper'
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
 * Tests E2E de l'échéance des tâches côté serveur : jours refusés, cohérence
 * avec la date de début, décalage, duplication, écart gardé par les séries,
 * export et import (fichiers antérieurs aux échéances compris).
 *
 * Isolation : base et paramètres remis à zéro avant chaque test (fixture `cleanState`).
 */

// API pure : pas de rechargement de la page après le reset
test.use({ ui: false })

/** Clé du jour à `days` jours d'aujourd'hui. */
const day = (days: number) => dayKey(localDate(days))

/**
 * Envoie POST /tasks dans la colonne « A faire ».
 * @param request Contexte de requête Playwright
 * @param dates Date de début et échéance
 */
async function postTask(request: APIRequestContext, dates: { startDate?: Date; dueDate?: string | null }) {
  const stageId = (await stageIds(request))['A faire']
  return request.post(`${API}/tasks`, {
    data: { stageId, position: 0, title: 'Dossier', version: '1.5.0', description: '', ...dates },
  })
}

/**
 * Crée une tâche, et la renvoie.
 * @param request Contexte de requête Playwright
 * @param dates Date de début et échéance
 */
async function createTask(
  request: APIRequestContext,
  dates: { startDate?: Date; dueDate?: string | null },
): Promise<RecurringTask> {
  const res = await postTask(request, dates)
  expect(res.ok(), await res.text()).toBeTruthy()
  return (await res.json()) as RecurringTask
}

/**
 * Envoie PATCH /tasks/:id.
 * @param request Contexte de requête Playwright
 * @param id Id de la tâche
 * @param data Champs modifiés
 */
function patchTask(request: APIRequestContext, id: number, data: Record<string, unknown>) {
  return request.patch(`${API}/tasks/${id}`, { data })
}

test.describe('Validation', () => {
  test('facultative, sans date de début, rendue telle quelle puis retirée', async ({ page }) => {
    expect((await createTask(page.request, {})).dueDate).toBeNull()

    const task = await createTask(page.request, { dueDate: '2026-12-31' })
    expect(task).toMatchObject({ dueDate: '2026-12-31', startDate: null })
    expect((await getTask(page.request, task.id)).dueDate).toBe('2026-12-31')

    expect((await patchTask(page.request, task.id, { dueDate: null })).ok()).toBeTruthy()
    expect((await getTask(page.request, task.id)).dueDate).toBeNull()
  })

  for (const dueDate of ['2026-02-30', '2026-12-31T10:00:00.000Z', '31/12/2026', '']) {
    test(`400 pour « ${dueDate} », à la création, à la modification et en lot`, async ({ page }) => {
      expect((await postTask(page.request, { dueDate })).status()).toBe(400)

      const task = await createTask(page.request, { dueDate: '2026-12-31' })
      expect((await patchTask(page.request, task.id, { dueDate })).status()).toBe(400)
      const batch = await page.request.patch(`${API}/tasks/batch`, { data: [{ id: task.id, dueDate }] })
      expect(batch.status()).toBe(400)
      expect((await getTask(page.request, task.id)).dueDate).toBe('2026-12-31')
    })
  }

  test('400 à la création si elle précède le jour de début, le même jour étant accepté', async ({ page }) => {
    const refused = await postTask(page.request, { startDate: localDate(2), dueDate: day(1) })
    expect(refused.status()).toBe(400)
    expect((await refused.json()).error).toContain("L'échéance ne peut pas précéder")

    await createTask(page.request, { startDate: localDate(2, 23), dueDate: day(2) })
  })

  test('400 si une seule des deux dates est changée et les rend incohérentes, sans rien enregistrer', async ({
    page,
  }) => {
    const task = await createTask(page.request, { startDate: localDate(2), dueDate: day(3) })

    expect((await patchTask(page.request, task.id, { dueDate: day(1), title: 'Changé' })).status()).toBe(400)
    const start = localDate(4).toISOString()
    expect((await patchTask(page.request, task.id, { startDate: start, title: 'Changé' })).status()).toBe(400)
    expect(await getTask(page.request, task.id)).toMatchObject({
      title: 'Dossier',
      startDate: localDate(2).toISOString(),
      dueDate: day(3),
    })

    // Les deux ensemble sont cohérentes
    expect((await patchTask(page.request, task.id, { startDate: start, dueDate: day(5) })).ok()).toBeTruthy()
  })

  test('une échéance incohérente annule tout le lot', async ({ page }) => {
    const first = await createTask(page.request, {})
    const second = await createTask(page.request, { startDate: localDate(2) })

    const res = await page.request.patch(`${API}/tasks/batch`, {
      data: [
        { id: first.id, dueDate: day(1) },
        { id: second.id, dueDate: day(1) },
      ],
    })
    expect(res.status()).toBe(400)
    expect((await getTask(page.request, first.id)).dueDate).toBeNull()
  })
})

test.describe('Décalage (shiftDueDate)', () => {
  test('l’échéance dépassée suit le début du même nombre de jours', async ({ page }) => {
    const task = await createTask(page.request, { startDate: localDate(1), dueDate: day(3) })

    // Début encore avant l'échéance : elle reste
    await patchTask(page.request, task.id, { startDate: localDate(3).toISOString(), shiftDueDate: true })
    expect((await getTask(page.request, task.id)).dueDate).toBe(day(3))

    const moved = await patchTask(page.request, task.id, { startDate: localDate(7).toISOString(), shiftDueDate: true })
    expect(moved.ok(), await moved.text()).toBeTruthy()
    expect(await moved.json()).toMatchObject({ startDate: localDate(7).toISOString(), dueDate: day(7) })
  })

  test('une échéance envoyée l’emporte, et reste contrôlée', async ({ page }) => {
    const task = await createTask(page.request, { startDate: localDate(1), dueDate: day(3) })
    const startDate = localDate(5).toISOString()

    const refused = await patchTask(page.request, task.id, { startDate, dueDate: day(4), shiftDueDate: true })
    expect(refused.status()).toBe(400)
    const accepted = await patchTask(page.request, task.id, { startDate, dueDate: day(9), shiftDueDate: true })
    expect(await accepted.json()).toMatchObject({ dueDate: day(9) })
  })
})

test('la copie d’une tâche garde son échéance', async ({ page }) => {
  const task = await createTask(page.request, { dueDate: day(3) })

  const res = await page.request.post(`${API}/tasks/${task.id}/duplicate`, { data: { title: 'Copie' } })
  expect(res.ok(), await res.text()).toBeTruthy()
  expect(await res.json()).toMatchObject({ dueDate: day(3) })
})

test('chaque occurrence a son échéance, à l’écart du modèle, modifié ou non avec la tâche', async ({ page }) => {
  const origin = await createRecurringTask(page.request, {
    title: 'Série',
    startDate: localDate(1),
    dueDate: day(3),
    recurrence: DAILY,
  })

  // Sans report : le modèle garde son écart de 2 jours
  await patchTask(page.request, origin.id, { dueDate: day(6), applyToSeries: false })
  await runRecurrences(page.request, plusMinutes(localDate(2), 1))

  // Avec report (par défaut) : écart de 1 jour
  await patchTask(page.request, origin.id, { dueDate: day(2) })
  await runRecurrences(page.request, plusMinutes(localDate(3), 1))

  // Échéance retirée : les suivantes n'en ont plus
  await patchTask(page.request, origin.id, { dueDate: null })
  await runRecurrences(page.request, plusMinutes(localDate(4), 1))

  const tasks = await seriesTasks(page.request, origin.recurrenceId!)
  expect(tasks.map((task) => task.dueDate)).toEqual([null, day(4), day(4), null])
})

test.describe('Export et import', () => {
  /**
   * Crée une série avec échéance, puis exporte les données.
   * @param request Contexte de requête Playwright
   */
  async function exportSeries(request: APIRequestContext) {
    const origin = await createRecurringTask(request, {
      title: 'Exportée',
      startDate: localDate(1),
      dueDate: day(2),
      recurrence: DAILY,
    })
    const exported = await (await request.get(`${API}/data/export`)).json()
    return { origin, exported }
  }

  test('l’échéance des tâches et l’écart des séries font l’aller-retour', async ({ page }) => {
    const { origin, exported } = await exportSeries(page.request)
    expect(exported.tasks[0].dueDate).toBe(day(2))
    expect(exported.recurrences[0].dueOffsetDays).toBe(1)

    const res = await page.request.post(`${API}/data/import`, { data: exported })
    expect(res.ok(), await res.text()).toBeTruthy()
    await runRecurrences(page.request, plusMinutes(localDate(2), 1))
    const tasks = await seriesTasks(page.request, origin.recurrenceId!)
    expect(tasks.map((task) => task.dueDate)).toEqual([day(2), day(3)])
  })

  test('un export antérieur aux échéances s’importe sans échéance', async ({ page }) => {
    const { origin, exported } = await exportSeries(page.request)
    for (const task of exported.tasks) delete task.dueDate
    for (const series of exported.recurrences) delete series.dueOffsetDays

    const res = await page.request.post(`${API}/data/import`, { data: exported })
    expect(res.ok(), await res.text()).toBeTruthy()
    await runRecurrences(page.request, plusMinutes(localDate(2), 1))
    const tasks = await seriesTasks(page.request, origin.recurrenceId!)
    expect(tasks.map((task) => task.dueDate)).toEqual([null, null])
  })

  test('400 pour un jour inexistant, sans toucher aux données', async ({ page }) => {
    const { origin, exported } = await exportSeries(page.request)
    exported.tasks[0].dueDate = '2026-02-30'

    expect((await page.request.post(`${API}/data/import`, { data: exported })).status()).toBe(400)
    expect((await getTask(page.request, origin.id)).dueDate).toBe(day(2))
  })
})
