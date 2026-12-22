import { createRouter, createWebHashHistory, RouteRecordRaw } from 'vue-router'
import { QUICK_ADD_ROUTE } from '@core/shared/quickAdd.constants'

// Pages chargées à leur première visite, pour ne pas occuper de mémoire avant.
// La coquille (en-tête, rail, notifications) l'est aussi : la fenêtre d'ajout
// rapide s'en passe. La première page est attendue avant le montage (cf. main.ts).
const routes: Array<RouteRecordRaw> = [
  {
    // Fenêtre principale : une page dans la coquille
    path: '/',
    component: () => import('../AppShell.vue'),
    children: [
      {
        path: '',
        name: 'Home',
        component: () => import('../pages/Home.vue'),
      },
      {
        path: 'settings',
        name: 'Settings',
        component: () => import('../pages/Settings.vue'),
      },
      {
        // Modèles de checklist, l'id du modèle sélectionné dans l'URL (cf. Checklists.vue)
        path: 'checklists/:id?',
        name: 'Checklists',
        component: () => import('../pages/Checklists.vue'),
      },
      {
        // Notes, l'id de la note sélectionnée dans l'URL (cf. Notes.vue)
        path: 'notes/:id?',
        name: 'Notes',
        component: () => import('../pages/Notes.vue'),
      },
      {
        // Tâches archivées, ouvertes depuis la page Paramètres
        path: 'archives',
        name: 'Archives',
        component: () => import('../pages/Archives.vue'),
      },
    ],
  },
  {
    // Fenêtre d'ajout rapide, ouverte par le raccourci global : page seule
    path: QUICK_ADD_ROUTE,
    name: 'QuickAdd',
    component: () => import('../pages/QuickAdd.vue'),
  },
]

const router = createRouter({
  history: createWebHashHistory(),
  routes,
})

export default router
