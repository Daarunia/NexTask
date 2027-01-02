<template>
  <header class="page-header">
    <Button
      v-if="back"
      icon="pi pi-arrow-left"
      text
      rounded
      severity="secondary"
      data-testid="btn-back"
      :aria-label="t('mobile.back')"
      @click="router.replace(parentRoute(router) ?? { name: 'Home' })"
    />
    <slot name="title">
      <h1 :class="['page-title', { small: back }]">{{ title }}</h1>
    </slot>
    <slot />
  </header>
</template>

<script setup lang="ts">
import Button from 'primevue/button'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { parentRoute } from '../utils/backButton'

/** En-tête d'un écran : retour à l'écran parent, titre et actions. */
defineProps<{ title?: string; back?: boolean }>()

const { t } = useI18n()
const router = useRouter()
</script>
