import type { Page } from '@playwright/test'
import { test, expect } from '../../fixtures/test'
import { API } from '../../helpers/api.helper'
import { createTaskViaApi, getTags } from '../../helpers/tag.helper'
import { createSavedFilter, getSavedFilters } from '../../helpers/savedFilter.helper'

/**
 * Tests E2E des filtres enregistrés dans la barre de recherche : enregistrer
 * le filtre courant sous un nom, le réappliquer d'un clic, le renommer, le
 * remplacer, le supprimer. Les règles de l'API sont couvertes par
 * saved-filters-api.spec.ts.
 *
 * Isolation, la base est remise à zéro avant chaque test (fixture `cleanState`).
 */

const COLUMN = 'A faire'
const OVERDUE = 'Relancer le client'
const OTHER = 'Lire un livre'

/**
 * Crée une tâche en retard taguée « travail » et une tâche sans date taguée
 * « maison », puis recharge le tableau.
 * @param page Page de l'app
 */
async function seed(page: Page) {
  const overdue = await createTaskViaApi(page.request, OVERDUE, ['travail'])
  const yesterday = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString()
  const res = await page.request.patch(`${API}/tasks/${overdue.id}`, { data: { startDate: yesterday } })
  expect(res.ok(), await res.text()).toBeTruthy()
  await createTaskViaApi(page.request, OTHER, ['maison'])
  await reload(page)
}

/**
 * Recharge le tableau, ses deux tâches affichées.
 * @param page Page de l'app
 */
async function reload(page: Page) {
  await page.reload()
  await expect(page.getByTestId('task-card')).toHaveCount(2)
}

/**
 * Id d'un tag par son nom.
 * @param page Page de l'app
 * @param name Nom exact du tag
 */
async function tagId(page: Page, name: string): Promise<number> {
  return (await getTags(page.request)).find((tag) => tag.name === name)!.id
}

test('enregistre le filtre courant, puis le réapplique à la place d’un autre', async ({
  page,
  taskBoard,
  tagFilter,
}) => {
  await seed(page)
  await expect(tagFilter.saveButton).toHaveCount(0)

  await tagFilter.select('travail')
  await tagFilter.input.click()
  await tagFilter.statusOption('En retard').click()
  await tagFilter.saveAs('En retard + travail')
  // Filtre déjà enregistré, plus rien à enregistrer
  await expect(tagFilter.saveButton).toHaveCount(0)

  // Conservé au redémarrage, à la différence du filtre lui-même
  await reload(page)
  await tagFilter.select('maison')
  await expect.poll(() => taskBoard.columnTaskTitles(COLUMN)).toEqual([OTHER])

  await tagFilter.input.click()
  await tagFilter.savedOption('En retard + travail').click()
  await tagFilter.expectChips(['travail'])
  await expect(tagFilter.statusChips).toHaveText(['En retard'])
  await expect(tagFilter.list).toBeHidden()
  await expect.poll(() => taskBoard.columnTaskTitles(COLUMN)).toEqual([OVERDUE])
})

test('trouve un filtre par son nom et remplace le texte saisi, au clavier', async ({ page, taskBoard, tagFilter }) => {
  await seed(page)
  await createSavedFilter(page.request, 'Lectures', { query: 'livre' })
  await createSavedFilter(page.request, 'Autre', { statuses: ['overdue'] })
  await reload(page)

  await tagFilter.search('lect')
  await expect(tagFilter.savedOptions).toHaveCount(1)
  // Première option, la recherche du texte
  await tagFilter.input.press('ArrowDown')
  await tagFilter.input.press('Enter')

  await expect(tagFilter.input).toHaveValue('livre')
  await expect(tagFilter.list).toBeHidden()
  await expect.poll(() => taskBoard.columnTaskTitles(COLUMN)).toEqual([OTHER])
})

test('refuse un nom vide ou déjà pris sous le champ', async ({ page, tagFilter }) => {
  await seed(page)
  await createSavedFilter(page.request, 'Travail', { query: 'livre' })
  await reload(page)

  await tagFilter.select('maison')
  await tagFilter.saveButton.click()
  await expect(tagFilter.nameInput).toBeFocused()
  await tagFilter.nameInput.press('Enter')
  await expect(tagFilter.nameError).toHaveText('Donne un nom au filtre.')

  await tagFilter.nameInput.fill('TRAVAIL')
  await expect(tagFilter.nameError).toHaveCount(0)
  await tagFilter.nameInput.press('Enter')
  await expect(tagFilter.nameError).toHaveText('Un filtre porte déjà ce nom.')

  // Échap abandonne la saisie sans vider le filtre
  await tagFilter.nameInput.press('Escape')
  await expect(tagFilter.nameForm).toHaveCount(0)
  await tagFilter.expectChips(['maison'])
  expect(await getSavedFilters(page.request)).toHaveLength(1)
})

test('renomme un filtre au clavier', async ({ page, tagFilter }) => {
  await createSavedFilter(page.request, 'Brouillon', { query: 'livre' })
  await page.reload()

  await tagFilter.input.click()
  await expect(tagFilter.savedOption('Brouillon')).toBeVisible()
  // Sans filtre actif, la première action de l'option active est le renommage
  await tagFilter.input.press('Tab')
  await expect(tagFilter.savedAction('Brouillon', 'rename')).toBeFocused()
  await page.keyboard.press('Enter')

  await expect(tagFilter.nameInput).toHaveValue('Brouillon')
  await tagFilter.nameInput.fill('Lectures')
  await tagFilter.nameInput.press('Enter')

  // La liste revient, avec le nouveau nom
  await expect(tagFilter.savedOption('Lectures')).toBeVisible()
  await expect(tagFilter.savedOption('Brouillon')).toHaveCount(0)
})

test('remplace les critères d’un filtre, puis annule', async ({ page, tagFilter, undoToast }) => {
  await seed(page)
  const saved = await createSavedFilter(page.request, 'Mon filtre', { query: 'livre' })
  await reload(page)

  await tagFilter.select('maison')
  await tagFilter.input.click()
  await tagFilter.runSavedAction('Mon filtre', 'update')
  await expect(undoToast.toast('Mon filtre')).toBeVisible()
  const maison = await tagId(page, 'maison')
  expect((await getSavedFilters(page.request))[0].criteria).toMatchObject({ query: '', tagIds: [maison] })

  await undoToast.undo('Mon filtre')
  await expect.poll(async () => (await getSavedFilters(page.request))[0].criteria).toEqual(saved.criteria)
})

test('supprime un filtre, puis le rétablit à sa place', async ({ page, tagFilter, undoToast }) => {
  await createSavedFilter(page.request, 'Premier', { query: 'a' })
  await createSavedFilter(page.request, 'Second', { query: 'b' })
  await page.reload()

  await tagFilter.input.click()
  await tagFilter.runSavedAction('Premier', 'delete')
  await expect(tagFilter.savedOptions).toHaveCount(1)
  await expect(undoToast.toast('Premier')).toBeVisible()

  await undoToast.undo('Premier')
  await expect
    .poll(async () => (await getSavedFilters(page.request)).map((filter) => filter.name))
    .toEqual(['Premier', 'Second'])
})

test('un filtre dont tous les tags sont supprimés est vide et ne s’applique plus', async ({
  page,
  taskBoard,
  tagFilter,
}) => {
  await seed(page)
  const travail = await tagId(page, 'travail')
  await createSavedFilter(page.request, 'Travail', { tagIds: [travail] })
  expect((await page.request.delete(`${API}/tags/${travail}`)).ok()).toBeTruthy()
  await reload(page)

  await tagFilter.select('maison')
  await tagFilter.input.click()
  const option = tagFilter.savedOption('Travail')
  await expect(option).toHaveAttribute('aria-disabled', 'true')
  await expect(option).toContainText('Vide')

  // Le filtre courant reste en place. `force`, Playwright n'agit pas sur un élément désactivé
  await option.click({ force: true })
  await tagFilter.expectChips(['maison'])
  await expect.poll(() => taskBoard.columnTaskTitles(COLUMN)).toEqual([OTHER])
})

test('mémorise les tags d’un filtre enregistré si le paramètre est activé', async ({
  page,
  header,
  tagFilter,
  settingsPage,
}) => {
  await seed(page)
  await createSavedFilter(page.request, 'Travail', { tagIds: [await tagId(page, 'travail')] })
  await reload(page)
  await header.goSettings()
  await settingsPage.rememberFilterSwitch.click()
  await expect(settingsPage.rememberFilterSwitch).toBeChecked()
  await header.goHome()

  await tagFilter.input.click()
  await tagFilter.savedOption('Travail').click()
  await tagFilter.expectChips(['travail'])

  await page.reload()
  await tagFilter.expectChips(['travail'])
})

test('les filtres enregistrés s’appliquent aussi dans le Planning', async ({ page, header, tagFilter }) => {
  await seed(page)
  await createSavedFilter(page.request, 'Retards', { statuses: ['overdue'] })
  await reload(page)

  await header.chooseView('Planning')
  await tagFilter.input.click()
  await tagFilter.savedOption('Retards').click()
  await expect(tagFilter.statusChips).toHaveText(['En retard'])
})
