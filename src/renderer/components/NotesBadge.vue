<template>
  <span
    v-if="titles.length"
    v-tooltip.top="infoTooltip(label, tooltipDisabled)"
    role="img"
    class="notes-badge"
    :data-count="titles.length"
    :aria-label="label"
  >
    <i class="pi pi-file" aria-hidden="true"></i>{{ titles.length }}
  </span>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useNoteStore } from '../stores/Note'
import { infoTooltip } from '../utils/tooltip.helper'
import { mentionedNoteIds } from '@core/shared/note.helper'

/**
 * Notes mentionnées par la description d'une tâche (icône de fichier et
 * nombre), sur les cartes du tableau, rien sans mention. Leurs titres servent
 * d'infobulle et de nom accessible. Une note supprimée n'est pas comptée,
 * une fois les notes chargées. Le `data-testid` est posé par le parent.
 */
const props = withDefaults(
  defineProps<{
    description?: string
    // Infobulle désactivée (ex : pendant un glisser-déposer)
    tooltipDisabled?: boolean
  }>(),
  { description: '', tooltipDisabled: false },
)

const { t } = useI18n()
const noteStore = useNoteStore()

// Titres des notes mentionnées, sans les notes supprimées
const titles = computed(() => {
  const ids = mentionedNoteIds(props.description)
  if (!noteStore.isLoaded) return ids.map(() => '')
  return ids.flatMap((id) => {
    const note = noteStore.getNoteById(id)
    return note ? [note.title] : []
  })
})

const label = computed(() =>
  t(
    'notes.cardTooltip',
    { count: titles.value.length, names: titles.value.filter(Boolean).join(', ') },
    titles.value.length,
  ),
)
</script>

<style scoped>
@reference "tailwindcss";

/* Discret comme le trombone des documents, chiffres à chasse fixe */
.notes-badge {
  @apply inline-flex shrink-0 items-center;
  gap: 2px;
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  color: var(--p-text-muted-color);
}

.notes-badge .pi {
  font-size: 12px;
}
</style>
