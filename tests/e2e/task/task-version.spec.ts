import { test, expect } from '../../fixtures/test'
import { API } from '../../helpers/api.helper'
import { getTasks } from '../../helpers/tag.helper'

/**
 * Tests E2E de la version d'une tâche : choisie parmi celles des paramètres ou
 * saisie librement, nettoyée de ses espaces, obligatoire et limitée en longueur
 * par le formulaire comme par l'API.
 *
 * Isolation : la base est remise à zéro avant chaque test (fixture `cleanState`).
 */

// Colonne seedée par défaut (voir prisma/seeds/fr/01_initial_stages.sql)
const COLUMN = 'A faire'

test('enregistre une version saisie hors des paramètres, sans ses espaces', async ({ page, taskBoard }) => {
  await taskBoard.openCreateDialog(COLUMN)
  await taskBoard.titleInput.fill('Version libre')
  await taskBoard.typeVersion('  2.1-beta ')
  await taskBoard.saveButton.click()
  await expect(taskBoard.dialog).toBeHidden()

  const task = (await getTasks(page.request)).find((candidate) => candidate.title === 'Version libre')
  expect(task?.version).toBe('2.1-beta')

  await taskBoard.openEditDialog('Version libre')
  await expect(taskBoard.versionInput).toHaveValue('2.1-beta')
})

test('propose toujours les versions des paramètres', async ({ taskBoard }) => {
  await taskBoard.openCreateDialog(COLUMN)
  await taskBoard.typeVersion('3.0')
  await taskBoard.selectVersion('1.4.5')
  await expect(taskBoard.versionInput).toHaveValue('1.4.5')
})

test('refuse une version vide', async ({ taskBoard }) => {
  await taskBoard.openCreateDialog(COLUMN)
  await taskBoard.titleInput.fill('Sans version')
  await taskBoard.typeVersion('   ')
  await taskBoard.saveButton.click()

  await expect(taskBoard.versionError).toHaveText('Choisis ou saisis une version')
  await expect(taskBoard.dialog).toBeVisible()
})

test("l'API refuse une version trop longue", async ({ page }) => {
  const stages = (await (await page.request.get(`${API}/stages`)).json()) as { id: number; name: string }[]
  const stageId = stages.find((stage) => stage.name === COLUMN)!.id
  const res = await page.request.post(`${API}/tasks`, {
    data: { stageId, position: 0, title: 'Trop long', version: 'v'.repeat(21), description: '' },
  })
  expect(res.status()).toBe(400)
})
