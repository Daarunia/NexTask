<template>
  <nav class="bottom-nav" :aria-label="t('nav.label')" data-testid="bottom-nav">
    <RouterLink
      v-for="entry in entries"
      :key="entry.route"
      :to="{ name: entry.route }"
      replace
      class="bottom-nav-link"
      :class="{ active: isActive(entry.route) }"
      :aria-current="isActive(entry.route) ? 'page' : undefined"
      :data-testid="`nav-${entry.route.toLowerCase()}`"
    >
      <span class="bottom-nav-icon"><i :class="['pi', entry.icon]" aria-hidden="true"></i></span>
      {{ entry.label }}
    </RouterLink>
  </nav>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

/** Navigation principale, en bas de l'écran. */
const { t } = useI18n()
const route = useRoute()

const entries = computed(() => [
  { route: 'Home', icon: 'pi-th-large', label: t('nav.kanban') },
  { route: 'Planning', icon: 'pi-calendar', label: t('nav.planning') },
  { route: 'Notes', icon: 'pi-file-edit', label: t('nav.notes') },
  { route: 'Checklists', icon: 'pi-list-check', label: t('nav.checklists') },
  { route: 'Settings', icon: 'pi-cog', label: t('nav.settings') },
])

/** Vrai pour l'entrée de la page affichée, les archives comptant pour les Paramètres. */
function isActive(name: string): boolean {
  return route.name === name || (name === 'Settings' && route.name === 'Archives')
}
</script>
