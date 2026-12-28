import { test, expect } from '../../fixtures/test'

/**
 * Tests E2E de la recherche de la page Paramètres : sections et lignes filtrées
 * sur leurs titres, libellés et descriptions (sans casse ni accents), sommaire
 * réduit aux sections trouvées, message quand rien ne correspond, et Ctrl+F.
 *
 * Isolation : base et paramètres remis à zéro avant chaque test (fixture `cleanState`).
 */

test.describe('Recherche des Paramètres', () => {
  test('ne garde que les lignes qui correspondent, et leurs sections', async ({ header, settingsPage }) => {
    await header.goSettings()
    await settingsPage.search.fill('langue')

    await expect(settingsPage.appearanceSection).toBeVisible()
    await expect(settingsPage.languageSelect).toBeVisible()
    await expect(settingsPage.colorRow).toBeHidden()
    await expect(settingsPage.navItem('Apparence')).toBeVisible()
    await expect(settingsPage.navItem('À propos')).toHaveCount(0)
  })

  test('une section trouvée par son titre garde toutes ses lignes, sans casse ni accents', async ({
    header,
    settingsPage,
  }) => {
    await header.goSettings()
    await settingsPage.search.fill('APPARENCE')

    await expect(settingsPage.languageSelect).toBeVisible()
    await expect(settingsPage.colorRow).toBeVisible()
    await expect(settingsPage.nav.getByRole('button')).toHaveText(['Apparence'])
  })

  test('signale une recherche sans résultat, puis rétablit toute la page', async ({ header, settingsPage }) => {
    await header.goSettings()
    // Nombre de sections propre à chaque édition (pas de section MCP dans NexTask Client)
    await expect(settingsPage.colorRow).toBeVisible()
    const sections = await settingsPage.nav.getByRole('button').count()
    expect(sections).toBeGreaterThan(1)

    await settingsPage.search.fill('introuvable')

    await expect(settingsPage.searchEmpty).toHaveText('Aucun réglage ne correspond à la recherche.')
    await expect(settingsPage.nav.getByRole('button')).toHaveCount(0)
    await expect(settingsPage.appearanceSection).toBeHidden()

    await settingsPage.search.fill('')
    await expect(settingsPage.searchEmpty).toBeHidden()
    await expect(settingsPage.nav.getByRole('button')).toHaveCount(sections)
    await expect(settingsPage.colorRow).toBeVisible()
  })

  test('Ctrl+F donne le focus à la recherche', async ({ page, header, settingsPage }) => {
    await header.goSettings()
    await settingsPage.root.getByRole('heading', { name: 'Paramètres' }).click()
    await page.keyboard.press('Control+f')
    await expect(settingsPage.search).toBeFocused()
  })
})
