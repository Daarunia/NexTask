<template>
  <!-- Séparateur focalisable (motif WAI-ARIA « window splitter ») : glissé ou déplacé
       aux flèches, il élargit son dialogue (cf. useDialogWidthResize). Nom, infobulle et
       gestionnaires sont posés par le parent. -->
  <hr
    :class="['resize-handle', `resize-${side}`]"
    aria-orientation="vertical"
    tabindex="0"
    :aria-valuenow="value"
    :aria-valuemin="min"
    :aria-valuemax="max"
  />
</template>

<script setup lang="ts">
import type { DialogResizeSide } from '../utils/dialogWidth.helper'

defineProps<{
  side: DialogResizeSide // bord du dialogue où se place la poignée
  value: number // largeur affichée, en px
  min: number
  max: number
}>()
</script>

<style scoped>
/* À cheval sur le bord du dialogue, sur toute sa hauteur. Le dialogue PrimeVue (transform)
   en est le repère, hors de la zone qui défile. */
.resize-handle {
  position: absolute;
  top: 0;
  bottom: 0;
  z-index: 11;
  width: 0.5rem;
  height: auto;
  margin: 0;
  border: 0;
  cursor: ew-resize;
  touch-action: none;
}

.resize-left {
  left: -0.25rem;
}

.resize-right {
  right: -0.25rem;
}

.resize-handle:hover,
.resize-handle:focus-visible {
  outline: none;
  background: color-mix(in srgb, var(--p-primary-color) 35%, transparent);
}
</style>
