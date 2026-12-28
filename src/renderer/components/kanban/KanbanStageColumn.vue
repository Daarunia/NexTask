<template>
  <div
    data-testid="stage-column"
    :data-stage-id="stage.id"
    :data-collapsed="collapsed"
    :data-color="stage.color ?? undefined"
    :class="['stages-container', { collapsed, colored: !!stage.color }]"
    :style="stage.color ? { '--stage-color': getTagColorStyle(stage.color).swatch } : undefined"
  >
    <!-- Colonne repliée : bande étroite avec son nom et son compteur, un clic la
         déplie. Toute la bande sert de poignée pour déplacer la colonne. -->
    <button
      v-if="collapsed"
      type="button"
      data-testid="btn-stage-expand"
      class="stage-strip stage-handle"
      :aria-label="t('board.expandStage', { name: stage.name })"
      @click="$emit('expand')"
    >
      <i class="pi pi-chevron-right" aria-hidden="true"></i>
      <span data-testid="stage-count" class="stage-count">{{ count }}</span>
      <span data-testid="stage-strip-name" class="stage-strip-name">{{ stage.name }}</span>
    </button>

    <template v-else>
      <KanbanStageHeader
        :stage="stage"
        :count="count"
        :editing="editing"
        @start-rename="$emit('start-rename')"
        @rename="(name) => $emit('rename', name)"
        @cancel-rename="$emit('cancel-rename')"
        @menu="(event) => $emit('menu', event)"
      />

      <!-- Cartes de la colonne (cf. KanbanStageTaskList), branchées par le tableau -->
      <slot />
    </template>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import KanbanStageHeader from './KanbanStageHeader.vue'
import type { Stage } from '../../types/stage.types'
import { getTagColorStyle } from '../../constants/tag.constants'

/**
 * Colonne du tableau, élément du glisser-déposer des colonnes : bande étroite
 * repliée, ou en-tête suivi de ses cartes (slot). Sa couleur est un liseré, en
 * haut ou sur sa bande repliée.
 */
defineProps<{
  stage: Stage
  collapsed: boolean // repliée en bande étroite
  count: string // compteur affiché, cf. stageCountLabel
  editing: boolean // nom en cours de modification
}>()

defineEmits<{
  expand: []
  'start-rename': []
  rename: [name: string]
  'cancel-rename': []
  menu: [event: Event]
}>()

const { t } = useI18n()
</script>

<style scoped>
@reference "tailwindcss";

.stages-container {
  @apply flex flex-col min-w-[300px] max-w-[400px] overflow-x-auto rounded-lg p-4;
  background-color: var(--p-surface-200);
}

/* Colonne colorée : liseré en haut, à la couleur choisie */
.stages-container.colored {
  box-shadow: inset 0 4px 0 var(--stage-color);
}

.app-dark .stages-container {
  background-color: var(--p-surface-900);
}

/* Emplacement de dépôt d'une colonne : cadre en pointillés teinté, contenu masqué */
.stages-container.dnd-ghost {
  background-color: color-mix(in srgb, var(--p-primary-color) 10%, transparent);
  outline: 2px dashed var(--p-primary-color);
  outline-offset: -2px;
  box-shadow: none;
}

.stages-container.dnd-ghost > * {
  visibility: hidden;
}

/* Colonne tenue : légèrement inclinée et soulevée, opaque malgré l'opacité 0.8
   posée en ligne par SortableJS sur sa copie (mode fallback) */
.stages-container.dnd-dragging {
  rotate: 1deg;
  box-shadow: 0 16px 32px rgb(0 0 0 / 0.25);
  opacity: 1 !important;
}

/* Le liseré de couleur suit la colonne tenue */
.stages-container.colored.dnd-dragging {
  box-shadow:
    inset 0 4px 0 var(--stage-color),
    0 16px 32px rgb(0 0 0 / 0.25);
}

/* Poignée du glisser-déposer : bande repliée, ou titre de l'en-tête */
.stages-container :deep(.stage-handle) {
  user-select: none;
}

/* Colonne repliée : bande étroite, à la hauteur des autres colonnes */
.stages-container.collapsed {
  @apply w-12 min-w-0 px-1 py-3;
}

.stage-strip {
  @apply flex h-full w-full cursor-pointer flex-col items-center gap-3 rounded-md py-1;
  background: none;
  border: none;
  color: inherit;
}

.stage-strip:hover {
  background-color: var(--p-surface-300);
}

.app-dark .stage-strip:hover {
  background-color: var(--p-surface-800);
}

.stage-strip:focus-visible {
  outline: 2px solid var(--p-primary-color);
  outline-offset: 1px;
}

/* Nom écrit de haut en bas, coupé s'il dépasse la hauteur de la colonne */
.stage-strip-name {
  @apply min-h-0 overflow-hidden text-lg text-ellipsis whitespace-nowrap;
  writing-mode: vertical-rl;
}

/* Compteur de la bande et de l'en-tête : seule touche de la couleur d'accent sur le tableau */
.stages-container :deep(.stage-count) {
  @apply rounded-full px-2 text-xs;
  background-color: var(--p-primary-100);
  color: var(--p-primary-700);
}

.app-dark .stages-container :deep(.stage-count) {
  background-color: color-mix(in srgb, var(--p-primary-400) 18%, transparent);
  color: var(--p-primary-400);
}
</style>
