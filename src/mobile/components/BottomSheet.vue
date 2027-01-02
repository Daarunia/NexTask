<template>
  <Drawer
    :visible="visible"
    position="bottom"
    :showCloseIcon="false"
    class="bottom-sheet"
    :aria-label="title"
    @update:visible="(open: boolean) => !open && $emit('close')"
  >
    <template #container>
      <div class="sheet-body" :data-testid="testId">
        <span class="sheet-handle" aria-hidden="true"></span>
        <h2 v-if="!hideTitle" class="sheet-title">{{ title }}</h2>
        <slot />
      </div>
    </template>
  </Drawer>
</template>

<script setup lang="ts">
import Drawer from 'primevue/drawer'

/** Feuille qui monte du bas de l'écran ; refermée au toucher du fond ou par le bouton retour. */
defineProps<{
  visible: boolean
  title: string // nom accessible, affiché en tête sauf hideTitle
  testId: string
  hideTitle?: boolean
}>()

defineEmits<{ close: [] }>()
</script>
