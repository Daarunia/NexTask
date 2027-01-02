import { App } from '@capacitor/app'
import type { Router } from 'vue-router'

// Calques PrimeVue ouverts au-dessus de la page
const OVERLAYS =
  '.p-drawer, .p-dialog, .p-confirmpopup, .p-popover, .p-select-overlay, .p-datepicker-panel, .p-tieredmenu, .p-menu-overlay'

/**
 * Bouton retour d'Android : ferme d'abord le calque ouvert (Échap, que les
 * composants savent déjà traiter, confirmation d'abandon comprise), puis revient à
 * l'écran parent, et met l'app en arrière-plan depuis le tableau.
 *
 * @param router Routeur de l'app
 */
export async function installBackButton(router: Router): Promise<void> {
  await App.addListener('backButton', () => {
    if (document.querySelector(OVERLAYS)) {
      const target = document.activeElement ?? document.body
      target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))
      return
    }
    const parent = parentRoute(router)
    if (parent) void router.replace(parent)
    else void App.minimizeApp()
  })
}

/**
 * Écran parent de celui affiché : la liste pour une note ou un modèle, les
 * Paramètres pour les archives, le tableau sinon. Null depuis le tableau.
 *
 * @param router Routeur de l'app
 */
export function parentRoute(router: Router): { name: string } | null {
  const { name, params } = router.currentRoute.value
  if (name === 'Home') return null
  if (params.id) return { name: String(name) }
  return { name: name === 'Archives' ? 'Settings' : 'Home' }
}
