import { createRouter, createWebHashHistory } from 'vue-router'

// Mêmes noms de routes que l'app desktop (cf. renderer/router) : les composants
// partagés y mènent sans savoir où ils s'affichent
export default createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: '/',
      component: () => import('./MobileShell.vue'),
      children: [
        { path: '', name: 'Home', component: () => import('./pages/BoardPage.vue') },
        { path: 'search', name: 'Search', component: () => import('./pages/SearchPage.vue') },
        { path: 'planning', name: 'Planning', component: () => import('./pages/PlanningPage.vue') },
        { path: 'notes/:id?', name: 'Notes', component: () => import('./pages/NotesPage.vue') },
        { path: 'checklists/:id?', name: 'Checklists', component: () => import('./pages/ChecklistsPage.vue') },
        { path: 'settings/:id?', name: 'Settings', component: () => import('./pages/SettingsPage.vue') },
        { path: 'archives', name: 'Archives', component: () => import('../renderer/pages/Archives.vue') },
      ],
    },
  ],
})
