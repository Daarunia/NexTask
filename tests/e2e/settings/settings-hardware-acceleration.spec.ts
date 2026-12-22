import { test, expect } from '../../fixtures/test'
import type { APIRequestContext } from '@playwright/test'
import { API } from '../../helpers/api.helper'

/**
 * Tests E2E du réglage « Accélération matérielle » de la page Paramètres :
 * valeur par défaut, persistance et proposition de redémarrage.
 *
 * En mode test, le rendu ne suit pas le réglage, le lancement est réputé fait
 * avec la valeur par défaut, et l'app ne redémarre pas : le main note la
 * demande, relue via GET /test/relaunch (oubliée par le reset).
 *
 * Isolation : base et paramètres remis à zéro avant chaque test (fixture `cleanState`).
 */

/** Vrai si un redémarrage a été demandé depuis le dernier reset. */
async function relaunchRequested(request: APIRequestContext): Promise<boolean> {
  const res = await request.get(`${API}/test/relaunch`)
  expect(res.ok()).toBeTruthy()
  return ((await res.json()) as { requested: boolean }).requested
}

test('désactivée par défaut, sans redémarrage proposé', async ({ page, header, settingsPage }) => {
  await header.goSettings()

  await expect(settingsPage.hardwareAccelerationSwitch).not.toBeChecked()
  await expect(settingsPage.hardwareAccelerationRestartButton).toHaveCount(0)
  expect(await relaunchRequested(page.request)).toBe(false)
})

test('propose de redémarrer tant que la valeur diffère de celle du lancement, même après rechargement', async ({
  page,
  header,
  settingsPage,
}) => {
  await header.goSettings()
  await settingsPage.hardwareAccelerationSwitch.click()
  await expect(settingsPage.hardwareAccelerationSwitch).toBeChecked()
  await expect(settingsPage.hardwareAccelerationRestartButton).toBeVisible()
  await expect(settingsPage.hardwareAccelerationRow).toContainText('Redémarrez NexTask')

  await page.reload()
  await expect(settingsPage.hardwareAccelerationSwitch).toBeChecked()
  await expect(settingsPage.hardwareAccelerationRestartButton).toBeVisible()

  await settingsPage.hardwareAccelerationSwitch.click()
  await expect(settingsPage.hardwareAccelerationSwitch).not.toBeChecked()
  await expect(settingsPage.hardwareAccelerationRestartButton).toHaveCount(0)
})

test('le bouton demande le redémarrage', async ({ page, header, settingsPage }) => {
  await header.goSettings()
  await settingsPage.hardwareAccelerationSwitch.click()
  await settingsPage.hardwareAccelerationRestartButton.click()

  await expect.poll(() => relaunchRequested(page.request)).toBe(true)
})

test('la remise à zéro des paramètres retire la proposition de redémarrage', async ({ header, settingsPage }) => {
  await header.goSettings()
  await settingsPage.hardwareAccelerationSwitch.click()
  await expect(settingsPage.hardwareAccelerationRestartButton).toBeVisible()

  await settingsPage.askReset()
  await settingsPage.confirmAcceptButton.click()

  await expect(settingsPage.hardwareAccelerationSwitch).not.toBeChecked()
  await expect(settingsPage.hardwareAccelerationRestartButton).toHaveCount(0)
})
