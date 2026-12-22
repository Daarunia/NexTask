import { test, expect } from '../../fixtures/test'
import { API } from '../../helpers/api.helper'
import { createTaskViaApi } from '../../helpers/tag.helper'
import { createNoteViaApi } from '../../helpers/note.helper'
import { isWindowIdle } from '../../helpers/window.helper'

/**
 * Tests E2E de la libération de la fenêtre masquée dans la zone de
 * notification : la réponse de la page, qui la retient dès qu'une saisie
 * serait perdue, et la tâche d'une notification cliquée avant que la page
 * recréée n'écoute. L'icône n'existe pas en test : le délai et la fermeture
 * sont couverts par tests/unit/window-release.spec.ts.
 */

test('le tableau au repos laisse libérer la fenêtre, un dialogue ouvert la retient', async ({
  electronApp,
  taskBoard,
}) => {
  await expect.poll(() => isWindowIdle(electronApp)).toBe(true)

  await taskBoard.openCreateDialog('A faire')
  expect(await isWindowIdle(electronApp)).toBe(false)

  await taskBoard.cancelButton.click()
  await expect(taskBoard.dialog).toHaveCount(0)
  await expect.poll(() => isWindowIdle(electronApp)).toBe(true)
})

test('un nom de colonne saisi mais pas validé retient la fenêtre', async ({ electronApp, page }) => {
  await page.getByTestId('btn-add-stage').click()
  expect(await isWindowIdle(electronApp)).toBe(true)

  await page.getByTestId('stage-name-input').fill('Brouillon')
  await page.getByTestId('stage-name-input').blur()
  expect(await isWindowIdle(electronApp)).toBe(false)

  await page.getByTestId('btn-cancel-stage').click()
  expect(await isWindowIdle(electronApp)).toBe(true)
})

test('une recherche en cours retient la fenêtre', async ({ electronApp, page }) => {
  await page.getByTestId('search-input').fill('facture')
  await expect.poll(() => isWindowIdle(electronApp)).toBe(false)
})

test('une note retient la fenêtre jusqu’à son enregistrement', async ({ electronApp, page, notesPage }) => {
  const note = await createNoteViaApi(page.request, 'Idées')
  await notesPage.open(note.id)

  await notesPage.titleInput.fill('Idées planning')
  expect(await isWindowIdle(electronApp)).toBe(false)
  await notesPage.expectSaved()
  expect(await isWindowIdle(electronApp)).toBe(true)

  // Titre refusé : rien n'est enregistré, la saisie reste à corriger
  await notesPage.titleInput.fill('')
  await expect(notesPage.titleError).toBeVisible()
  expect(await isWindowIdle(electronApp)).toBe(false)
})

test('une notification cliquée pendant le chargement de la page ouvre sa tâche', async ({ page, taskBoard }) => {
  const task = await createTaskViaApi(page.request, 'Annoncée trop tôt')

  await page.reload({ waitUntil: 'commit' })
  await page.request.post(`${API}/test/click-notification`, { data: { taskIds: [task.id] } })

  await expect(taskBoard.dialog).toBeVisible()
  await expect(taskBoard.titleInput).toHaveValue('Annoncée trop tôt')
})
