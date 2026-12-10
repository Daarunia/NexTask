import { test, expect } from '../../fixtures/test'
import { API } from '../../helpers/api.helper'
import { createTaskViaApi } from '../../helpers/tag.helper'
import { createNoteViaApi } from '../../helpers/note.helper'

/**
 * Tests E2E du raccourci Ctrl+F dans toute l'application : il donne le focus
 * au champ de recherche de la page affichée (Archives, Checklists, Notes) et
 * sélectionne son texte. Sous le dialogue de tâche, il est ignoré.
 *
 * Le tableau est couvert par header/board-search.spec.ts.
 *
 * Isolation : la base est remise à zéro avant chaque test (fixture `cleanState`).
 */

test('Ctrl+F donne le focus à la recherche des archives', async ({ page, header, archivesPage }) => {
  const task = await createTaskViaApi(page.request, 'Migrer la base')
  expect((await page.request.put(`${API}/tasks/${task.id}`)).ok()).toBeTruthy()

  await header.goArchives()
  await expect(archivesPage.items).toHaveCount(1)

  await page.locator('body').click()
  await page.keyboard.press('Control+f')
  await expect(archivesPage.search).toBeFocused()
})

test('Ctrl+F donne le focus à la recherche des checklists', async ({ page, header, checklistsPage }) => {
  const res = await page.request.post(`${API}/checklist-templates`, { data: { name: 'Revue de code', items: [] } })
  expect(res.status()).toBe(201)

  await header.goChecklists()
  await expect(checklistsPage.search).toBeVisible()

  await page.locator('body').click()
  await page.keyboard.press('Control+f')
  await expect(checklistsPage.search).toBeFocused()
})

test('Ctrl+F donne le focus à la recherche des notes et sélectionne son texte', async ({ page, notesPage }) => {
  const note = await createNoteViaApi(page.request, 'Compte rendu')
  await notesPage.open(note.id)

  // Focus sur la liste : dans l'éditeur de la note, Ctrl+F ouvre sa propre recherche
  await notesPage.search.fill('compte')
  await notesPage.row('Compte rendu').click()
  await page.keyboard.press('Control+f')
  await expect(notesPage.search).toBeFocused()

  // Texte sélectionné : la saisie suivante le remplace
  await page.keyboard.type('rendu')
  await expect(notesPage.search).toHaveValue('rendu')
})

test('Ctrl+F est ignoré sous le dialogue de tâche', async ({ page, taskBoard, tagFilter }) => {
  await taskBoard.openCreateDialog('A faire')

  await page.keyboard.press('Control+f')
  await expect(tagFilter.input).not.toBeFocused()
  await expect(page.getByTestId('task-dialog')).toBeVisible()
})
