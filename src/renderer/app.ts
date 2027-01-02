import { createApp } from 'vue'
import type { Router } from 'vue-router'
import App from './App.vue'
import { createPinia } from 'pinia'
import './style.css'
import PrimeVue from 'primevue/config'
import ToastService from 'primevue/toastservice'
import ConfirmationService from 'primevue/confirmationservice'
import Tooltip from 'primevue/tooltip'
import Aura from '@primeuix/themes/aura'
import { setupI18n } from './i18n'

/**
 * Crée l'app Vue et la monte dans la page : stores, PrimeVue, langue. Commun à
 * tous les points d'entrée du renderer, qui fournissent leurs routes. Les ponts
 * (`globalThis.server`, `settings`…, cf. types/global.d.ts) doivent exister
 * avant l'import de ce module, lus dès le chargement des helpers.
 *
 * @param router Routeur du point d'entrée
 */
export async function mountApp(router: Router): Promise<void> {
  const app = createApp(App)
  const pinia = createPinia()

  app.use(pinia)
  app.use(router)
  app.use(PrimeVue, {
    license:
      'eyJpZCI6IjQ4MzgxMDQzLTY2MjctNGQ0ZC04M2MwLTkzNTEwMTg2NjM0ZSIsInByb2R1Y3QiOiJwcmltZXVpIiwidGllciI6ImNvbW11bml0eSIsInR5cGUiOiJkZXYiLCJpYXQiOjE3ODQyMjkwNTAsImV4cCI6MTgxNTc2NTA1MH0.qVJvuNXG7ABnceENJ-N-CyWTFqegDmNA23La3zNAEVxL81AI-TJYx6gOrPJigHBaltNNnMhuW28uCSElaglrDA',
    theme: { preset: Aura, options: { darkModeSelector: '.app-dark' } },
  })
  app.use(ToastService)
  app.use(ConfirmationService)
  // Infobulles aux couleurs du thème (v-tooltip), à la place de l'attribut title natif
  app.directive('tooltip', Tooltip)

  // Route et langue résolues avant le montage : la fenêtre d'ajout rapide
  // s'affiche sans l'en-tête de l'app, et le premier rendu est dans la bonne langue
  await Promise.all([router.isReady(), setupI18n(app)])
  app.mount('#app')
}
