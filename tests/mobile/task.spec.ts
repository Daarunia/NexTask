import { expect, test } from './fixtures'

test('ajoute une tâche en reconnaissant la date et les tags', async ({ app, page }) => {
  await app.open()
  await page.getByTestId('btn-add-task').first().tap()
  await page.getByTestId('quick-add-title').fill('Appeler le plombier demain 9h #perso')
  await expect(page.getByTestId('quick-add-detected')).toContainText('#perso')
  await page.getByTestId('quick-add-submit').tap()
  await expect(app.card('Appeler le plombier')).toContainText('perso')
  await expect(app.card('#perso')).toHaveCount(0)
})

test('« Plus de détails » ouvre le formulaire prérempli', async ({ app, page }) => {
  await app.open()
  await page.getByTestId('btn-add-task').first().tap()
  await page.getByTestId('quick-add-title').fill('Rapport #travail')
  await page.getByTestId('quick-add-details').tap()
  await expect(page.getByTestId('task-dialog')).toBeVisible()
  await page.getByTestId('task-save-btn').tap()
  await expect(app.card('Rapport')).toContainText('travail')
})

test('modifie une tâche, le bouton d’enregistrement restant visible', async ({ app, api, page }) => {
  await api.createTask('Ancien titre', { description: 'Texte' })
  await app.open()
  await app.card('Ancien titre').tap()
  await expect(page.getByTestId('task-save-btn')).toBeInViewport({ ratio: 1 })
  await page.getByTestId('task-title-input').fill('Nouveau titre')
  await page.getByTestId('task-save-btn').tap()
  await expect(app.card('Nouveau titre')).toBeVisible()
})

test('appui long : déplace vers une autre colonne', async ({ app, api, page }) => {
  await api.createTask('À déplacer')
  const stages = await api.stages()
  await app.open()
  await app.longPress('À déplacer')
  await page.getByTestId('action-stage').filter({ hasText: stages[1].name }).tap()
  await expect
    .poll(async () => (await api.call<{ title: string; stageId: number }[]>('GET', '/tasks'))[0].stageId)
    .toBe(stages[1].id)
})

test('appui long : change la priorité et les tags', async ({ app, api, page }) => {
  await api.createTask('Autre', { position: 1, tags: ['Maison'] })
  await api.createTask('À trier')
  await app.open()
  await app.longPress('À trier')
  await page.getByTestId('action-priority-high').tap()
  await expect(app.card('À trier').getByTestId('task-priority')).toBeVisible()

  await expect(page.getByTestId('task-actions')).toBeHidden()
  await app.longPress('À trier')
  await page.getByTestId('action-tags').tap()
  const options = page.getByTestId('action-options')
  await expect(options).toBeInViewport()
  await options.getByText('Maison').tap()
  await expect(app.card('À trier')).toContainText('Maison')
})

test('appui long : archive, puis annule', async ({ app, api, page }) => {
  await api.createTask('À archiver')
  await app.open()
  await app.longPress('À archiver')
  await page.getByTestId('action-archive').tap()
  await expect(app.card('À archiver')).toHaveCount(0)
  await page.getByRole('button', { name: 'Annuler' }).tap()
  await expect(app.card('À archiver')).toBeVisible()
})
