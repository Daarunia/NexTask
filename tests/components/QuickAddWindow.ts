import type { Locator, Page } from '@playwright/test'
import type { ElectronApplication } from 'playwright'
import { expect } from '@playwright/test'
import { API } from '../helpers/api.helper'

/**
 * Page object de la fenêtre d'ajout rapide : saisie et éléments reconnus.
 */
export class QuickAddWindow {
  readonly page: Page
  readonly title: Locator
  readonly chips: Locator
  readonly smartHint: Locator
  readonly error: Locator

  constructor(page: Page) {
    this.page = page
    this.title = page.getByTestId('quick-add-title')
    this.chips = page.getByTestId('quick-add-chip')
    this.smartHint = page.getByTestId('quick-add-smart-hint')
    this.error = page.getByTestId('quick-add-error')
  }

  /**
   * Ouvre la fenêtre, comme le raccourci global (jamais enregistré en test).
   * @param electronApp App Electron lancée
   * @param page Fenêtre principale
   */
  static async open(electronApp: ElectronApplication, page: Page): Promise<QuickAddWindow> {
    const [win] = await Promise.all([
      electronApp.waitForEvent('window'),
      page.request.post(`${API}/test/open-quick-add`),
    ])
    const quickAdd = new QuickAddWindow(win)
    await expect(quickAdd.title).toBeVisible()
    return quickAdd
  }

  /**
   * Chip d'un élément reconnu.
   * @param kind Nature de l'élément
   */
  chip(kind: 'date' | 'time' | 'recurrence' | 'tag'): Locator {
    return this.page.locator(`[data-testid="quick-add-chip"][data-kind="${kind}"]`)
  }

  /** Envoie la saisie et attend la fermeture de la fenêtre. */
  async submit() {
    const closed = this.page.waitForEvent('close')
    // Touche enfoncée seulement : l'envoi peut fermer la fenêtre avant le relâchement
    await this.page.keyboard.down('Enter')
    await closed
  }
}
