import { expect, mobileApi, MOBILE_TOKEN, test } from './fixtures'

test('se connecte avec l’adresse et le jeton, refuse un jeton faux', async ({ app, api, page }) => {
  await api.createTask('Tâche du serveur')
  await page.goto('/')
  await page.getByTestId('server-connect-url').fill(mobileApi())
  await page.getByTestId('server-connect-token').fill('faux')
  await page.getByTestId('server-connect-submit').tap()
  await expect(page.getByTestId('server-connect-status')).toBeVisible()

  await page.getByTestId('server-connect-token').fill(MOBILE_TOKEN)
  await page.getByTestId('server-connect-submit').tap()
  await expect(app.card('Tâche du serveur')).toBeVisible()

  // Serveur et jeton retrouvés au lancement suivant
  await page.reload()
  await expect(app.card('Tâche du serveur')).toBeVisible()
})

test('se déconnecte depuis les paramètres', async ({ app, page }) => {
  await app.open()
  await app.goTo('settings')
  await page.getByTestId('settings-server').tap()
  await page.getByTestId('btn-server-disconnect').tap()
  await page.getByTestId('btn-confirm-accept').tap()
  await expect(page.getByTestId('server-connect-token')).toBeVisible()
  await expect(page.getByTestId('server-connect-url')).toHaveValue(mobileApi())
})

test('affiche en direct une tâche ajoutée par un autre client', async ({ app, api }) => {
  await app.open()
  await api.createTask('Ajoutée ailleurs')
  await expect(app.card('Ajoutée ailleurs')).toBeVisible()
})

test('une adresse en http hors du réseau local avertit sans bloquer', async ({ page }) => {
  await page.goto('/')
  const warning = page.getByTestId('server-connect-insecure')
  await page.getByTestId('server-connect-url').fill('http://nextask.example')
  await page.getByTestId('server-connect-token').fill('jeton')
  await expect(warning).toBeVisible()
  await expect(page.getByTestId('server-connect-submit')).toBeEnabled()
  await page.getByTestId('server-connect-url').fill('http://192.168.1.10:3000')
  await expect(warning).toBeHidden()
})
