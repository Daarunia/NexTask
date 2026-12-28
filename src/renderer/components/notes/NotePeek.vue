<template>
  <!-- Volet d'aperçu d'une note, ouvert depuis une mention, par-dessus la page et ses dialogues -->
  <Drawer
    :visible="!!note"
    position="right"
    class="note-peek"
    data-testid="note-peek"
    :style="{ width: 'min(480px, 92vw)' }"
    :pt="{ pcCloseButton: { root: { 'data-testid': 'btn-note-peek-close' } } }"
    @update:visible="(visible: boolean) => !visible && close()"
  >
    <template #header>
      <span class="peek-label"><i class="pi pi-file" aria-hidden="true"></i>{{ t('notes.peekTitle') }}</span>
      <Button
        v-if="store.peekCanNavigate"
        data-testid="btn-note-peek-open"
        icon="pi pi-external-link"
        :aria-label="t('notes.openInNotes')"
        v-tooltip.bottom="t('notes.openInNotes')"
        severity="secondary"
        text
        rounded
        @click="openInNotes"
      />
    </template>

    <!-- Recréé à chaque changement de note, son démontage enregistre la précédente -->
    <NoteEditor v-if="note" ref="editor" :key="note.id" :note="note" :withActions="false" />
  </Drawer>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import Drawer from 'primevue/drawer'
import Button from 'primevue/button'
import { useI18n } from 'vue-i18n'
import NoteEditor from './NoteEditor.vue'
import { useNoteStore } from '../../stores/Note'

/**
 * Aperçu d'une note dans un volet à droite (cf. noteStore.openPeek), ouvert
 * par un clic sur une mention sans quitter la page ni le dialogue en cours.
 * La note y reste modifiable, avec l'enregistrement automatique de la page
 * Notes, qui peut aussi l'ouvrir en entier.
 */

const store = useNoteStore()
const router = useRouter()
const { t } = useI18n()

const editor = ref<InstanceType<typeof NoteEditor> | null>(null)

// Note affichée, absente si elle a été supprimée entre-temps
const note = computed(() => (store.peekNoteId === null ? undefined : store.getNoteById(store.peekNoteId)))

/**
 * Ferme le volet, après l'envoi des modifications en attente
 */
async function close() {
  await editor.value?.flush()
  store.closePeek()
}

/**
 * Ouvre la note dans la page Notes, avec ses mentions
 */
async function openInNotes() {
  const id = store.peekNoteId
  await close()
  if (id !== null) await router.push({ name: 'Notes', params: { id: String(id) } })
}
</script>

<style scoped>
@reference "tailwindcss";

.peek-label {
  @apply flex flex-1 items-center gap-1.5 text-xs font-semibold tracking-wide uppercase;
  color: var(--p-text-muted-color);
}

.peek-label .pi {
  font-size: 0.75rem;
}
</style>
