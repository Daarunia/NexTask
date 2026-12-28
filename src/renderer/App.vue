<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { useSettingsStore } from './stores/Settings'
import { needsConnection } from './utils/server.helper'

// Écran de connexion de NexTask Client, chargé seulement s'il sert
const ServerConnect = defineAsyncComponent(() => import('./components/server/ServerConnect.vue'))

const settings = useSettingsStore()
const route = useRoute()

// NexTask Client sans serveur qui accepte la connexion : écran de connexion à la
// place de la fenêtre principale. L'ajout rapide garde sa page, qui montre l'échec
const showConnection = computed(() => needsConnection && route.name !== 'QuickAdd')

// Paramètres (thème, langue) chargés par la coquille ou par l'ajout rapide, absents ici
onMounted(() => {
  if (showConnection.value) void settings.load()
})
</script>

<template>
  <ServerConnect v-if="showConnection" />

  <!-- Coquille de la fenêtre principale ou page d'ajout rapide seule (cf. router) -->
  <router-view v-else />
</template>
