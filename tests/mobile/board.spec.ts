import { expect, test } from './fixtures'

test('les onglets mènent aux colonnes', async ({ app, api, page }) => {
  const stages = await api.stages()
  await api.createTask('Dans la deuxième', { stageId: stages[1].id })
  await app.open()
  await expect(app.card('Dans la deuxième')).not.toBeInViewport()
  await page.getByTestId('stage-tab').nth(1).tap()
  await expect(app.card('Dans la deuxième')).toBeInViewport()
})

test('change de tableau', async ({ app, api, page }) => {
  await api.createTask('Du premier tableau')
  await api.call('POST', '/boards', { name: 'Maison', columns: { mode: 'default' } })
  await app.open()
  await page.getByTestId('board-switcher').tap()
  await page.getByTestId('board-switcher-menu').getByText('Maison').tap()
  await expect(page.getByTestId('board-switcher')).toContainText('Maison')
  await expect(app.card('Du premier tableau')).toHaveCount(0)
})

test('cherche une tâche et un filtre la retient', async ({ app, api, page }) => {
  await api.createTask('Rapport annuel', { priority: 'high' })
  await api.createTask('Courses', { position: 1 })
  await app.open()
  await page.getByTestId('btn-search').tap()
  await page.getByTestId('search-input').fill('rapport')
  await expect(app.card('Rapport annuel')).toBeVisible()
  await expect(app.card('Courses')).toHaveCount(0)
  await app.card('Rapport annuel').tap()
  await expect(page.getByTestId('task-dialog')).toBeVisible()
})
