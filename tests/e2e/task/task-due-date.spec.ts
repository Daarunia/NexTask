import type { APIRequestContext } from '@playwright/test'
import { dayKey } from '@core/shared/day.helper'
import { test, expect } from '../../fixtures/test'
import { API } from '../../helpers/api.helper'
import { getTask, localDate, stageIds } from '../../helpers/recurrence.helper'

/**
 * Tests E2E de l'échéance des tâches dans l'interface : dialogue de tâche,
 * repère et menu des cartes, tri d'une colonne, filtres rapides et Planning. Le
 * serveur est couvert par task-due-date-api.spec.ts, les calculs par
 * tests/unit/due-date.spec.ts.
 *
 * Isolation : base et paramètres remis à zéro avant chaque test (fixture `cleanState`).
 */

const COLUMN = 'A faire'

/** Clé du jour à `days` jours d'aujourd'hui. */
const day = (days: number) => dayKey(localDate(days))

/** Dates d'une tâche à créer. */
interface Dates {
  startDate?: Date
  dueDate?: string
}

/**
 * Crée des tâches dans la colonne `COLUMN`, dans l'ordre donné.
 * @param request Contexte de requête Playwright
 * @param tasks Titres et dates
 * @returns Ids des tâches, dans le même ordre
 */
async function createTasks(request: APIRequestContext, tasks: [string, Dates][]): Promise<number[]> {
  const stageId = (await stageIds(request))[COLUMN]
  const ids: number[] = []
  for (const [position, [title, dates]] of tasks.entries()) {
    const res = await request.post(`${API}/tasks`, {
      data: { stageId, position, title, version: '1.0.0', description: '', ...dates },
    })
    expect(res.ok(), await res.text()).toBeTruthy()
    ids.push(((await res.json()) as { id: number }).id)
  }
  return ids
}

test.describe('Dialogue de tâche', () => {
  test('une échéance saisie à la création s’affiche sur la carte, puis se retire', async ({ page, taskBoard }) => {
    await taskBoard.openCreateDialog(COLUMN)
    await taskBoard.titleInput.fill('Dossier')
    await taskBoard.fillDueDate(day(1))
    await taskBoard.fillAndSave({})

    await expect(taskBoard.cardDueDate('Dossier')).toHaveText('Demain')
    await expect(taskBoard.cardStartDate('Dossier')).toHaveCount(0)
    const tasks = (await (await page.request.get(`${API}/tasks`)).json()) as { dueDate: string | null }[]
    expect(tasks.map((task) => task.dueDate)).toEqual([day(1)])

    await taskBoard.openEditDialog('Dossier')
    await expect(taskBoard.dueDateInput).not.toHaveValue('')
    await taskBoard.clearDueDate()
    await taskBoard.fillAndSave({})
    await expect(taskBoard.taskCard('Dossier')).toBeVisible()
    await expect(taskBoard.cardDueDate('Dossier')).toHaveCount(0)
  })

  test('refuse une échéance antérieure au début, avec son motif', async ({ page, taskBoard }) => {
    const [id] = await createTasks(page.request, [['Dossier', { startDate: localDate(3) }]])
    await page.reload()

    await taskBoard.openEditDialog('Dossier')
    await taskBoard.fillDueDate(day(2))
    await taskBoard.saveButton.click()
    await expect(taskBoard.dueDateError).toHaveText("L'échéance ne peut pas précéder la date de début")
    await expect(taskBoard.dialog).toBeVisible()

    await taskBoard.fillDueDate(day(3))
    await taskBoard.fillAndSave({})
    expect((await getTask(page.request, id)).dueDate).toBe(day(3))
  })
})

test('le repère dit si l’échéance est à venir, du jour ou dépassée', async ({ page, taskBoard }) => {
  await createTasks(page.request, [
    ['Prochaine', { startDate: localDate(-2), dueDate: day(1) }],
    ['Du jour', { dueDate: day(0) }],
    ['Manquée', { dueDate: day(-1) }],
    ['Sans', { startDate: localDate(-2) }],
  ])
  await page.reload()

  await expect(taskBoard.cardDueDate('Prochaine')).toHaveAttribute('data-state', 'upcoming')
  await expect(taskBoard.cardDueDate('Prochaine')).toHaveAttribute('aria-label', /^Échéance le /)
  await expect(taskBoard.cardDueDate('Du jour')).toHaveAttribute('data-state', 'today')
  await expect(taskBoard.cardDueDate('Du jour')).toHaveAttribute('aria-label', /^Échéance aujourd’hui, /)
  await expect(taskBoard.cardDueDate('Manquée')).toHaveAttribute('data-state', 'overdue')
  await expect(taskBoard.cardDueDate('Manquée')).toHaveAttribute('aria-label', /^Échéance dépassée, /)

  // Un début passé ne signale un retard que sans échéance
  await expect(taskBoard.cardStartDate('Prochaine')).toHaveAttribute('data-state', 'started')
  await expect(taskBoard.cardDueDate('Sans')).toHaveCount(0)
  await expect(taskBoard.cardStartDate('Sans')).toHaveAttribute('data-state', 'past')
})

test.describe('Menu de la carte', () => {
  test('pose une échéance à demain, puis la retire', async ({ page, taskBoard }) => {
    const [id] = await createTasks(page.request, [['Dossier', {}]])
    await page.reload()

    await taskBoard.openCardMenu('Dossier')
    await taskBoard.cardMenuItem('Échéance').hover()
    // Rien à retirer sans échéance
    await expect(taskBoard.cardMenuItem('Retirer l’échéance')).toHaveAttribute('aria-disabled', 'true')
    await taskBoard.cardMenuItem('Demain').click()
    await expect(taskBoard.cardDueDate('Dossier')).toHaveText('Demain')
    await expect.poll(async () => (await getTask(page.request, id)).dueDate).toBe(day(1))
    expect((await getTask(page.request, id)).startDate).toBeNull()

    await taskBoard.setCardDate('Dossier', 'Échéance', 'Retirer l’échéance')
    await expect(taskBoard.cardDueDate('Dossier')).toHaveCount(0)
    await expect.poll(async () => (await getTask(page.request, id)).dueDate).toBeNull()
  })

  test('refuse un jour antérieur au début, et le signale', async ({ page, taskBoard }) => {
    const [id] = await createTasks(page.request, [['Dossier', { startDate: localDate(3), dueDate: day(4) }]])
    await page.reload()

    await taskBoard.setCardDate('Dossier', 'Échéance', 'Aujourd’hui')
    const toast = page.locator('.p-toast-message').first()
    await expect(toast).toContainText('Échéance non enregistrée')
    await expect(toast).toContainText("L'échéance ne peut pas précéder la date de début")
    expect((await getTask(page.request, id)).dueDate).toBe(day(4))
  })

  test('un début repoussé après l’échéance la décale d’autant', async ({ page, taskBoard }) => {
    const [id] = await createTasks(page.request, [['Dossier', { startDate: localDate(-1), dueDate: day(0) }]])
    await page.reload()

    await taskBoard.setCardDate('Dossier', 'Date de début', 'Demain')
    await expect(taskBoard.cardDueDate('Dossier')).toHaveAttribute('datetime', day(2))
    await expect.poll(async () => (await getTask(page.request, id)).dueDate).toBe(day(2))
  })
})

test.describe('Tri d’une colonne', () => {
  test('trie par échéance, enregistre l’ordre et l’annule', async ({ page, taskBoard, undoToast }) => {
    const before = ['Sans', 'Tard', 'Tôt']
    await createTasks(page.request, [
      ['Sans', {}],
      ['Tard', { dueDate: day(9) }],
      ['Tôt', { dueDate: day(2) }],
    ])
    await page.reload()

    await taskBoard.openStageMenu(COLUMN)
    await page.getByRole('menuitem', { name: 'Trier par échéance' }).click()
    await expect.poll(() => taskBoard.columnTaskTitles(COLUMN)).toEqual(['Tôt', 'Tard', 'Sans'])
    await expect(undoToast.toast(COLUMN)).toContainText('Liste triée par échéance')

    await undoToast.undo(COLUMN)
    await expect.poll(() => taskBoard.columnTaskTitles(COLUMN)).toEqual(before)
    await page.reload()
    await expect.poll(() => taskBoard.columnTaskTitles(COLUMN)).toEqual(before)
  })

  test('l’action est grisée sans aucune échéance dans la colonne', async ({ page, taskBoard }) => {
    await createTasks(page.request, [['Sans', { startDate: localDate(1) }]])
    await page.reload()

    await taskBoard.openStageMenu(COLUMN)
    await expect(page.getByRole('menuitem', { name: 'Trier par échéance' })).toHaveAttribute('aria-disabled', 'true')
  })
})

test.describe('Filtres rapides', () => {
  const TASKS: [string, Dates][] = [
    ['Commencée', { startDate: localDate(-3), dueDate: day(3) }],
    ['Dépassée', { dueDate: day(-1) }],
    ['Début passé', { startDate: localDate(-3) }],
    ['Du jour', { dueDate: day(0) }],
  ]

  for (const [status, titles] of [
    ['En retard', ['Dépassée', 'Début passé']],
    ['Aujourd’hui', ['Du jour']],
    ['7 prochains jours', ['Commencée']],
  ] as const) {
    test(`« ${status} » tient compte des échéances`, async ({ page, taskBoard, tagFilter }) => {
      await createTasks(page.request, TASKS)
      await page.reload()

      await tagFilter.input.click()
      await tagFilter.statusOption(status).click()
      await expect.poll(() => taskBoard.columnTaskTitles(COLUMN)).toEqual([...titles])
    })
  }
})

test.describe('Planning', () => {
  test('une tâche qui n’a qu’une échéance reste à planifier, avec son repère', async ({ page, planningPage }) => {
    await createTasks(page.request, [['Dossier', { dueDate: day(1) }]])
    await page.reload()
    await planningPage.open()

    const card = planningPage.panelCard('Dossier')
    await expect(planningPage.cardDueDate(card)).toHaveText('Demain')
    await expect(planningPage.cardDueDate(card)).toHaveAttribute('data-state', 'upcoming')
    await expect(planningPage.event('Dossier')).toHaveCount(0)
  })

  test('déplacer le début au-delà de l’échéance la décale, l’annulation rend les deux', async ({
    page,
    planningPage,
    undoToast,
  }) => {
    // Demain doit être dans la grille du mois : absent quand aujourd'hui est un dimanche de fin de mois
    test.skip(localDate(1).getDate() === 1 && localDate(0).getDay() === 0, "Demain n'est pas dans la grille affichée")

    const start = localDate(0, 10)
    const [id] = await createTasks(page.request, [['Dossier', { startDate: start, dueDate: day(0) }]])
    await page.reload()
    await planningPage.open()
    await expect(planningPage.cardDueDate(planningPage.event('Dossier'))).toHaveAttribute('data-state', 'today')

    await planningPage.drag(planningPage.event('Dossier'), planningPage.cell(localDate(1)))
    await expect(planningPage.cardDueDate(planningPage.eventOn(localDate(1), 'Dossier'))).toHaveAttribute(
      'datetime',
      day(1),
    )
    expect(await getTask(page.request, id)).toMatchObject({
      startDate: localDate(1, 10).toISOString(),
      dueDate: day(1),
    })

    await undoToast.undo('Dossier')
    await expect
      .poll(async () => {
        const { startDate, dueDate } = await getTask(page.request, id)
        return { startDate, dueDate }
      })
      .toEqual({ startDate: start.toISOString(), dueDate: day(0) })
    await expect(planningPage.cardDueDate(planningPage.eventOn(localDate(0), 'Dossier'))).toHaveAttribute(
      'datetime',
      day(0),
    )
  })
})
