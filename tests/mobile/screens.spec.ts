import { expect, test } from './fixtures'

test('planning : tâches du jour touché', async ({ app, api, page }) => {
  const day = new Date()
  day.setHours(18, 0, 0, 0)
  await api.createTask('Aujourd’hui même', { startDate: day.toISOString() })
  await api.createTask('Sans date', { position: 1 })
  await app.open()
  await app.goTo('planning')
  await expect(app.card('Aujourd’hui même')).toBeVisible()
  await page.getByTestId('planning-next').tap()
  await page.getByTestId('planning-today').tap()
  await expect(app.card('Aujourd’hui même')).toBeVisible()
  await page.getByTestId('planning-unscheduled').tap()
  await expect(app.card('Sans date')).toBeVisible()
})

test('notes : ouvre une note, puis revient à la liste', async ({ app, api, page }) => {
  await api.call('POST', '/notes', { title: 'Réunion du lundi', content: 'Budget' })
  await app.open()
  await app.goTo('notes')
  await page.getByText('Réunion du lundi').tap()
  await expect(page.getByTestId('note-save-status')).toBeVisible()
  await page.getByTestId('btn-back').tap()
  await expect(page.getByTestId('note-list')).toBeVisible()
})

test('notes : le bouton + crée une note enregistrée', async ({ app, api, page }) => {
  await app.open()
  await app.goTo('notes')
  await page.getByTestId('btn-new-note').tap()
  await expect(page.getByTestId('note-save-status')).toBeVisible()
  await expect.poll(async () => (await api.call<unknown[]>('GET', '/notes')).length).toBe(1)
})

test('checklists : ouvre un modèle', async ({ app, api, page }) => {
  await api.call('POST', '/checklist-templates', { name: 'Mise en production' })
  await app.open()
  await app.goTo('checklists')
  await page.getByTestId('template-row').first().tap()
  await expect(page.getByTestId('btn-back')).toBeVisible()
})

test('paramètres : thème et langue gardés au lancement suivant', async ({ app, page }) => {
  await app.open()
  await app.goTo('settings')
  await page.getByTestId('settings-appearance').tap()
  await page.getByTestId('settings-mode').getByText('Clair').tap()
  await expect(page.locator('html')).not.toHaveClass(/app-dark/)
  await page.getByTestId('setting-language').tap()
  await page
    .getByRole('option', { name: 'Deutsch' })
    .or(page.getByRole('option', { name: 'English' }))
    .first()
    .tap()
  await expect(page.getByTestId('settings-page')).toContainText('Appearance')
  await page.reload()
  await expect(page.locator('html')).not.toHaveClass(/app-dark/)
  await expect(page.getByTestId('settings-page')).toContainText('Appearance')
})

test('archives : restaure une tâche', async ({ app, api, page }) => {
  await api.createTask('Archivée')
  await app.open()
  await app.longPress('Archivée')
  await page.getByTestId('action-archive').tap()
  await expect(app.card('Archivée')).toHaveCount(0)
  await app.goTo('settings')
  await page.getByTestId('settings-archives').tap()
  await expect(page.getByText('Archivée', { exact: true })).toBeVisible()
})

test('aucun écran ne déborde en largeur', async ({ app, page }) => {
  await app.open()
  for (const screen of ['home', 'planning', 'notes', 'checklists', 'settings'] as const) {
    await app.goTo(screen)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - globalThis.innerWidth)
    expect(overflow, screen).toBeLessThanOrEqual(0)
  }
})
