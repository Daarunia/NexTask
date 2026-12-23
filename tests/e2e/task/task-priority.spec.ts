import type { APIRequestContext } from '@playwright/test'
import type { TaskPriority } from '@core/shared/task.constants'
import { test, expect } from '../../fixtures/test'
import { API } from '../../helpers/api.helper'
import { getTask, localDate, stageIds } from '../../helpers/recurrence.helper'

/**
 * Tests E2E de la priorité des tâches dans l'interface : dialogue de tâche,
 * repère et menu des cartes, tri d'une colonne, filtre de la recherche et
 * Planning. Le serveur est couvert par task-priority-api.spec.ts, l'ordre du
 * tri par tests/unit/priority.spec.ts.
 *
 * Isolation : base et paramètres remis à zéro avant chaque test (fixture `cleanState`).
 */

const COLUMN = 'A faire'

/**
 * Crée des tâches dans la colonne `COLUMN`, dans l'ordre donné.
 * @param request Contexte de requête Playwright
 * @param tasks Titres et priorités
 * @param startDate Date de début commune, aucune par défaut
 * @returns Ids des tâches, dans le même ordre
 */
async function createTasks(
  request: APIRequestContext,
  tasks: [string, TaskPriority][],
  startDate: Date | null = null,
): Promise<number[]> {
  const stageId = (await stageIds(request))[COLUMN]
  const ids: number[] = []
  for (const [position, [title, priority]] of tasks.entries()) {
    const res = await request.post(`${API}/tasks`, {
      data: {
        stageId,
        position,
        title,
        priority,
        version: '1.0.0',
        description: '',
        startDate: startDate?.toISOString() ?? null,
      },
    })
    expect(res.ok(), await res.text()).toBeTruthy()
    ids.push(((await res.json()) as { id: number }).id)
  }
  return ids
}

test.describe('Dialogue de tâche', () => {
  test('une priorité choisie à la création s’affiche sur la carte, puis se retire', async ({ taskBoard }) => {
    await taskBoard.openCreateDialog(COLUMN)
    await expect(taskBoard.prioritySelect).toContainText('Aucune')
    await taskBoard.selectPriority('Haute')
    await taskBoard.fillAndSave({ title: 'Prioritaire' })
    await expect(taskBoard.cardPriority('Prioritaire')).toHaveAccessibleName('Priorité haute')

    await taskBoard.openEditDialog('Prioritaire')
    await expect(taskBoard.prioritySelect).toContainText('Haute')
    await taskBoard.selectPriority('Aucune')
    await taskBoard.fillAndSave({})
    await expect(taskBoard.taskCard('Prioritaire')).toBeVisible()
    await expect(taskBoard.cardPriority('Prioritaire')).toHaveCount(0)
  })

  test('se choisit au clavier', async ({ page, taskBoard }) => {
    await taskBoard.openCreateDialog(COLUMN)
    const combobox = page.getByRole('combobox', { name: 'Priorité' })
    await combobox.focus()
    await combobox.press('ArrowDown')
    await expect(page.getByRole('option', { name: 'Haute', exact: true })).toBeVisible()
    await combobox.press('End')
    await combobox.press('Enter')
    await expect(taskBoard.prioritySelect).toContainText('Haute')
  })
})

test.describe('Menu de la carte', () => {
  test('change la priorité, coche la valeur actuelle et la retire', async ({ page, taskBoard }) => {
    const [id] = await createTasks(page.request, [['Courses', 'none']])
    await page.reload()
    await expect(taskBoard.cardPriority('Courses')).toHaveCount(0)

    await taskBoard.setCardPriority('Courses', 'Moyenne')
    await expect(taskBoard.cardPriority('Courses')).toHaveAccessibleName('Priorité moyenne')
    await expect.poll(async () => (await getTask(page.request, id)).priority).toBe('medium')

    await taskBoard.openCardMenu('Courses')
    await taskBoard.cardMenuItem('Priorité').hover()
    await expect(taskBoard.cardMenu.locator('.menu-option-current')).toContainText('Moyenne')
    await taskBoard.cardMenuItem('Aucune').click()
    await expect(taskBoard.cardPriority('Courses')).toHaveCount(0)
    await expect.poll(async () => (await getTask(page.request, id)).priority).toBe('none')
  })

  test('un enregistrement refusé garde la priorité affichée et le signale', async ({ page, taskBoard }) => {
    await createTasks(page.request, [['Courses', 'low']])
    await page.reload()

    await page.route('**/tasks/*', (route) =>
      route.request().method() === 'PATCH'
        ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"Erreur simulée"}' })
        : route.fallback(),
    )
    await taskBoard.setCardPriority('Courses', 'Haute')

    await expect(page.locator('.p-toast-message').first()).toContainText('Priorité non enregistrée')
    await expect(taskBoard.cardPriority('Courses')).toHaveAccessibleName('Priorité basse')
    await page.unrouteAll({ behavior: 'ignoreErrors' })
  })
})

test.describe('Tri d’une colonne', () => {
  test('trie par priorité, enregistre l’ordre et l’annule', async ({ page, taskBoard, undoToast }) => {
    const before = ['Sans', 'Basse', 'Haute 1', 'Moyenne', 'Haute 2']
    const sorted = ['Haute 1', 'Haute 2', 'Moyenne', 'Basse', 'Sans']
    await createTasks(page.request, [
      ['Sans', 'none'],
      ['Basse', 'low'],
      ['Haute 1', 'high'],
      ['Moyenne', 'medium'],
      ['Haute 2', 'high'],
    ])
    await page.reload()

    await taskBoard.openStageMenu(COLUMN)
    await page.getByRole('menuitem', { name: 'Trier par priorité' }).click()
    await expect.poll(() => taskBoard.columnTaskTitles(COLUMN)).toEqual(sorted)
    await expect(undoToast.toast(COLUMN)).toContainText('Liste triée par priorité')

    await undoToast.undo(COLUMN)
    await expect.poll(() => taskBoard.columnTaskTitles(COLUMN)).toEqual(before)
    await page.reload()
    await expect.poll(() => taskBoard.columnTaskTitles(COLUMN)).toEqual(before)
  })

  test('l’action est grisée sans aucune priorité dans la colonne', async ({ page, taskBoard }) => {
    await createTasks(page.request, [['Sans', 'none']])
    await page.reload()

    await taskBoard.openStageMenu(COLUMN)
    await expect(page.getByRole('menuitem', { name: 'Trier par priorité' })).toHaveAttribute('aria-disabled', 'true')
  })
})

test.describe('Filtre de la recherche', () => {
  test('les priorités présentes sont proposées, se cumulent en OU et se retirent', async ({
    page,
    taskBoard,
    tagFilter,
  }) => {
    await createTasks(page.request, [
      ['Urgente', 'high'],
      ['Un jour', 'low'],
      ['Sans', 'none'],
    ])
    await page.reload()

    await tagFilter.input.click()
    await expect(tagFilter.priorityOptions).toHaveCount(2)
    await tagFilter.priorityOption('Priorité haute').click()
    await expect(tagFilter.priorityChips).toHaveText(['Priorité haute'])
    await expect.poll(() => taskBoard.columnTaskTitles(COLUMN)).toEqual(['Urgente'])

    await tagFilter.search('priorité b')
    await tagFilter.priorityOption('Priorité basse').click()
    await expect.poll(() => taskBoard.columnTaskTitles(COLUMN)).toEqual(['Urgente', 'Un jour'])

    // Retour arrière sur une saisie vide : la dernière chip part
    await tagFilter.input.press('Backspace')
    await expect(tagFilter.priorityChips).toHaveText(['Priorité haute'])

    await tagFilter.clearButton.click()
    await expect(tagFilter.priorityChips).toHaveCount(0)
    await expect.poll(() => taskBoard.columnTaskTitles(COLUMN)).toEqual(['Urgente', 'Un jour', 'Sans'])
  })
})

test('le Planning affiche la priorité et suit le filtre', async ({ page, planningPage, tagFilter }) => {
  await createTasks(
    page.request,
    [
      ['Urgente', 'high'],
      ['Sans', 'none'],
    ],
    localDate(0, 10),
  )
  await page.reload()
  await planningPage.open()

  await expect(planningPage.eventPriority('Urgente')).toHaveAccessibleName('Priorité haute')
  await expect(planningPage.event('Sans')).toBeVisible()
  await expect(planningPage.eventPriority('Sans')).toHaveCount(0)

  await tagFilter.input.click()
  await tagFilter.priorityOption('Priorité haute').click()
  await expect(planningPage.event('Sans')).toHaveCount(0)
  await expect(planningPage.event('Urgente')).toBeVisible()
})
