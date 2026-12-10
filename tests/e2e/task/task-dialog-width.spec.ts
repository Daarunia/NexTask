import type { Page } from '@playwright/test'
import { test, expect } from '../../fixtures/test'
import type { AppSettings } from '@core/shared/settings.constants'

/**
 * Tests E2E de l'élargissement du dialogue de tâche par ses bords : à la
 * souris (un dialogue centré grandit des deux côtés), aux flèches du clavier,
 * retour à la largeur par défaut au double-clic, et largeur gardée d'une
 * ouverture à l'autre.
 *
 * Isolation : base et paramètres remis à zéro avant chaque test (fixture `cleanState`).
 */

// Colonne seedée par défaut (voir prisma/seeds/fr/01_initial_stages.sql)
const COLUMN = 'A faire'

// Largeur par défaut du dialogue (cf. TASK_DIALOG_DEFAULT_WIDTH)
const DEFAULT_WIDTH = 672

/**
 * Largeur enregistrée dans les paramètres.
 * @param page Page de l'app
 */
async function savedWidth(page: Page): Promise<number | null> {
  const all = await page.evaluate(() =>
    (globalThis as unknown as { settings: { getAll: () => Promise<AppSettings> } }).settings.getAll(),
  )
  return all.taskDialogWidth
}

test('élargit le dialogue par son bord droit et garde la largeur à la réouverture', async ({ page, taskBoard }) => {
  await taskBoard.openCreateDialog(COLUMN)
  expect(await taskBoard.dialogWidth()).toBe(DEFAULT_WIDTH)

  // Centré : le bord suit le pointeur, la largeur gagne le double du déplacement
  await taskBoard.dragDialogEdge('right', 50)
  await expect.poll(() => taskBoard.dialogWidth()).toBe(DEFAULT_WIDTH + 100)
  await expect.poll(() => savedWidth(page)).toBe(DEFAULT_WIDTH + 100)

  await page.keyboard.press('Escape')
  await expect(taskBoard.dialog).toBeHidden()
  await taskBoard.openCreateDialog(COLUMN)
  expect(await taskBoard.dialogWidth()).toBe(DEFAULT_WIDTH + 100)
})

test('ne rétrécit pas sous la largeur par défaut, et y revient au double-clic', async ({ page, taskBoard }) => {
  await taskBoard.openCreateDialog(COLUMN)

  await taskBoard.dragDialogEdge('left', 40)
  expect(await taskBoard.dialogWidth()).toBe(DEFAULT_WIDTH)

  await taskBoard.dragDialogEdge('left', -40)
  await expect.poll(() => taskBoard.dialogWidth()).toBe(DEFAULT_WIDTH + 80)

  await taskBoard.resizeHandle('left').dblclick()
  await expect.poll(() => taskBoard.dialogWidth()).toBe(DEFAULT_WIDTH)
  await expect.poll(() => savedWidth(page)).toBeNull()
})

test('élargit et rétrécit le dialogue aux flèches du clavier', async ({ page, taskBoard }) => {
  await taskBoard.openCreateDialog(COLUMN)
  const handle = taskBoard.resizeHandle('right')
  await handle.focus()

  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => taskBoard.dialogWidth()).toBe(DEFAULT_WIDTH + 64)
  await expect(handle).toHaveAttribute('aria-valuenow', String(DEFAULT_WIDTH + 64))

  await page.keyboard.press('ArrowLeft')
  await expect.poll(() => taskBoard.dialogWidth()).toBe(DEFAULT_WIDTH + 32)
  await expect.poll(() => savedWidth(page)).toBe(DEFAULT_WIDTH + 32)
})
