<template>
  <div data-testid="notes-page" class="notes-page">
    <!-- Volet gauche, liste des notes -->
    <aside class="notes-list">
      <div class="notes-list-head">
        <h1 class="notes-list-title">{{ t('notes.title') }}</h1>
        <Button
          data-testid="btn-new-note"
          icon="pi pi-plus"
          class="notes-new"
          :aria-label="t('notes.newNote')"
          :title="t('notes.newNote')"
          :disabled="status !== 'ready' || busy"
          text
          rounded
          @click="createNote"
        />
      </div>

      <NoteList
        v-if="status === 'ready' && notes.length"
        v-model:search="search"
        :notes="notes"
        :selectedId="selected?.id ?? null"
        @select="select"
      />
    </aside>

    <!-- Volet droit, note sélectionnée ou état vide -->
    <div class="notes-main">
      <template v-if="status === 'ready'">
        <div v-if="!notes.length" data-testid="notes-empty" class="empty-pane">
          <div>
            <div class="empty-icon"><i class="pi pi-file-edit" aria-hidden="true"></i></div>
            <h2 class="empty-title">{{ t('notes.emptyTitle') }}</h2>
            <p class="empty-text">{{ t('notes.emptyText') }}</p>
            <Button
              data-testid="btn-create-first-note"
              icon="pi pi-plus"
              :label="t('notes.createFirst')"
              :disabled="busy"
              @click="createNote"
            />
          </div>
        </div>

        <!-- Recréé à chaque changement de note, son démontage enregistre la précédente -->
        <NoteEditor
          v-else-if="selected"
          ref="editor"
          :key="selected.id"
          :note="selected"
          :autofocusTitle="focusTitleOf === selected.id"
          withBacklinks
          @focused="focusTitleOf = null"
          @delete="(target) => askDelete(target, selected!)"
        />

        <div v-else data-testid="note-no-selection" class="empty-pane">
          <div>
            <h2 class="empty-title">{{ t('notes.chooseTitle') }}</h2>
            <p class="empty-text">{{ t('notes.chooseText') }}</p>
          </div>
        </div>
      </template>

      <div v-else-if="status === 'error'" data-testid="notes-load-error" class="empty-pane">
        <div>
          <p class="empty-text">{{ t('notes.loadFailedDetail') }}</p>
          <Button :label="t('common.retry')" icon="pi pi-refresh" @click="load" />
        </div>
      </div>

      <div v-else class="empty-pane">
        <ProgressSpinner />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
import Button from 'primevue/button'
import ProgressSpinner from 'primevue/progressspinner'
import { useI18n } from 'vue-i18n'
import NoteList from '../components/notes/NoteList.vue'
import NoteEditor from '../components/notes/NoteEditor.vue'
import { useNoteStore } from '../stores/Note'
import type { Note } from '../types/note.types'
import { getLogger } from '../utils/logger'
import { useErrorToast } from '../utils/toast.helper'
import { useDangerConfirm } from '../utils/confirm.helper'

/**
 * Page Notes (`/notes/:id?`), prise de notes en deux volets, sur le modèle de
 * la page Checklists. L'id de la note sélectionnée est dans l'URL, l'aperçu
 * d'une note peut donc ouvrir directement la bonne. La sélection change par
 * `router.replace`, l'historique ne garde que la page.
 */

const logger = getLogger()
const store = useNoteStore()
const route = useRoute()
const router = useRouter()
const confirmDanger = useDangerConfirm()
const showError = useErrorToast()
const { t } = useI18n()

const status = ref<'loading' | 'error' | 'ready'>('loading')
const busy = ref(false) // création ou suppression en cours
const search = ref('')
const editor = ref<InstanceType<typeof NoteEditor> | null>(null)

// Note dont le titre doit recevoir le focus à l'ouverture (nouvelle note)
const focusTitleOf = ref<number | null>(null)

const notes = computed(() => store.getAllNotes)

// Note désignée par l'URL, absente si l'id est inconnu (note supprimée, lien périmé)
const selected = computed(() => {
  const raw = route.params.id
  const id = Number(Array.isArray(raw) ? raw[0] : raw)
  return Number.isInteger(id) ? store.getNoteById(id) : undefined
})

/**
 * Chargement des notes, depuis le serveur : leurs nombres de mentions ont pu
 * changer depuis les descriptions de tâche
 */
async function load() {
  status.value = 'loading'
  try {
    await store.loadAllNotes(true)
    status.value = 'ready'
  } catch (error) {
    logger.error('Erreur lors du chargement de la page Notes :', error)
    status.value = 'error'
  }
}

onMounted(load)

/**
 * Sélectionne une note, ou aucune, en remplaçant l'URL
 * @param id Id de la note, `null` pour aucune
 */
async function select(id: number | null) {
  if (id === (selected.value?.id ?? null)) return
  await router.replace(id === null ? { name: 'Notes' } : { name: 'Notes', params: { id: String(id) } })
}

/**
 * Crée une note « Nouvelle note », la sélectionne et place le curseur dans son titre
 */
async function createNote() {
  if (busy.value) return
  busy.value = true

  try {
    const created = await store.createNote(t('notes.newTitle'))
    search.value = ''
    focusTitleOf.value = created.id
    await select(created.id)
  } catch {
    showError(t('notes.createFailed'), t('notes.createFailedDetail'))
  } finally {
    busy.value = false
  }
}

/**
 * Demande confirmation avant de supprimer une note, dans une bulle ancrée
 * sur le bouton ⋯
 * @param target Bouton ⋯ de l'éditeur
 * @param note Note à supprimer
 */
function askDelete(target: HTMLElement | undefined, note: Note) {
  confirmDanger({
    target,
    message: t('notes.deleteConfirm', { title: note.title }),
    acceptLabel: t('common.delete'),
    accept: () => deleteNote(note),
  })
}

/**
 * Supprime une note puis sélectionne sa voisine (la suivante, sinon la précédente)
 * @param note Note à supprimer
 */
async function deleteNote(note: Note) {
  if (busy.value) return
  busy.value = true

  const list = notes.value
  const index = list.findIndex((item) => item.id === note.id)
  const neighbor = list[index + 1] ?? list[index - 1]

  try {
    // Plus rien à enregistrer sur une note qui disparaît
    editor.value?.discard()
    await store.deleteNote(note.id)
    await select(neighbor?.id ?? null)
  } catch {
    showError(t('notes.deleteFailed'), t('notes.deleteFailedDetail'))
  } finally {
    busy.value = false
  }
}

// Modifications en attente envoyées avant de quitter la page
onBeforeRouteLeave(async () => {
  await editor.value?.flush()
})
</script>

<style scoped>
@reference "tailwindcss";

.notes-page {
  @apply grid h-full;
  grid-template-columns: 288px minmax(0, 1fr);
}

.notes-list {
  @apply flex min-h-0 flex-col gap-2.5;
  padding: 18px 12px;
  border-right: 1px solid var(--p-content-border-color);
}

.notes-list-head {
  @apply flex items-center justify-between px-1;
}

.notes-list-title {
  @apply m-0 text-lg font-semibold;
  color: var(--p-text-color);
}

.notes-new {
  width: 28px !important;
  height: 28px !important;
}

.notes-main {
  @apply min-h-0 overflow-hidden;
}

.empty-pane {
  @apply grid h-full place-items-center p-6 text-center;
  color: var(--p-text-muted-color);
}

.empty-icon {
  @apply mx-auto mb-3 grid size-12 place-items-center rounded-xl;
  background-color: var(--p-highlight-background);
  color: var(--p-primary-color);
}

.empty-icon .pi {
  font-size: 1.5rem;
}

.empty-title {
  @apply m-0 mb-1 text-[17px] font-bold;
  color: var(--p-text-color);
}

.empty-text {
  @apply mx-auto mt-0 mb-3.5;
  max-width: 34ch;
}
</style>
