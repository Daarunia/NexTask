<template>
  <aside data-testid="note-backlinks" class="backlinks" :aria-label="t('notes.backlinks')">
    <h2 class="backlinks-title">
      <i class="pi pi-link" aria-hidden="true"></i>
      <span data-testid="note-backlinks-title">{{
        state === 'ready' && tasks.length
          ? t('notes.backlinksCount', { count: tasks.length }, tasks.length)
          : t('notes.backlinks')
      }}</span>
    </h2>

    <p v-if="state === 'error'" class="backlinks-empty">{{ t('notes.backlinksFailed') }}</p>
    <p v-else-if="state === 'ready' && !tasks.length" data-testid="note-backlinks-empty" class="backlinks-empty">
      {{ t('notes.backlinksEmpty') }}
    </p>

    <ul v-if="tasks.length" class="backlinks-list">
      <li v-for="task in tasks" :key="task.id">
        <button
          type="button"
          data-testid="note-backlink-task"
          :data-task-id="task.id"
          class="backlink"
          :disabled="task.isHistorized"
          @click="openTask(task)"
        >
          <span class="backlink-title">{{ task.title }}</span>
          <span class="backlink-where">{{ whereLabel(task) }}</span>
        </button>
      </li>
    </ul>

    <template v-if="notes.length">
      <h2 class="backlinks-title notes-title">{{ t('notes.linkedNotes') }}</h2>
      <div class="linked-notes">
        <RouterLink
          v-for="note in notes"
          :key="note.id"
          data-testid="note-backlink-note"
          :to="{ name: 'Notes', params: { id: String(note.id) } }"
          replace
          class="linked-note"
        >
          <i class="pi pi-file" aria-hidden="true"></i>{{ note.title }}
        </RouterLink>
      </div>
    </template>
  </aside>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useNoteStore } from '../../stores/Note'
import { useBoardStore } from '../../stores/Board'
import { useStageStore } from '../../stores/Stage'
import { useTaskStore } from '../../stores/Task'
import type { NoteBacklinks, NoteBacklinkTask } from '../../types/note.types'
import { getLogger } from '../../utils/logger'

/**
 * Tâches (archivées comprises) et notes qui mentionnent une note, à droite
 * de son éditeur dans la page Notes. Un clic sur une tâche active l'ouvre sur
 * son tableau ; une tâche archivée est seulement signalée.
 */

const props = defineProps<{
  noteId: number
}>()

const noteStore = useNoteStore()
const boardStore = useBoardStore()
const stageStore = useStageStore()
const taskStore = useTaskStore()
const router = useRouter()
const { t } = useI18n()

const state = ref<'loading' | 'ready' | 'error'>('loading')
const tasks = ref<NoteBacklinks['tasks']>([])
const notes = ref<NoteBacklinks['notes']>([])

onMounted(async () => {
  try {
    // Tableaux et colonnes pour situer les tâches, depuis leur cache s'il est valide
    const [backlinks] = await Promise.all([
      noteStore.loadBacklinks(props.noteId),
      boardStore.loadAllBoards(),
      stageStore.loadAllStages(),
    ])
    tasks.value = backlinks.tasks
    notes.value = backlinks.notes
    state.value = 'ready'
  } catch (error) {
    getLogger().warn(`Mentions de la note ${props.noteId} indisponibles :`, error)
    state.value = 'error'
  }
})

/**
 * Emplacement d'une tâche : « Tableau · Colonne », ou « Archivée »
 * @param task Tâche qui mentionne la note
 */
function whereLabel(task: NoteBacklinkTask): string {
  if (task.isHistorized) return t('notes.archived')
  const stage = stageStore.getAllStages.find((s) => s.id === task.stageId)
  const board = boardStore.getAllBoards.find((b) => b.id === (task.boardId ?? stage?.boardId))
  return [board?.name, stage?.name].filter(Boolean).join(' · ')
}

/**
 * Ouvre une tâche active sur son tableau
 * @param task Tâche qui mentionne la note
 */
async function openTask(task: NoteBacklinkTask) {
  if (task.isHistorized) return
  // Tâche absente du cache (créée depuis, par un assistant ou une récurrence) : colonnes
  // et tâches relues, pour que le tableau la retrouve
  if (!taskStore.getAllTasks.some((cached) => cached.id === task.id)) {
    try {
      await stageStore.loadAllStages(true)
    } catch (error) {
      getLogger().warn(`Relecture des tâches avant l'ouverture de la tâche ${task.id} impossible :`, error)
    }
  }
  await boardStore.showTask(task.id)
  await router.push({ name: 'Home' })
}
</script>

<style scoped>
@reference "tailwindcss";

.backlinks {
  @apply flex flex-col gap-2;
}

.backlinks-title {
  @apply m-0 flex items-center gap-1.5 text-[13px] font-semibold;
  color: var(--p-text-color);
}

.backlinks-title .pi {
  font-size: 0.75rem;
}

.notes-title {
  @apply mt-3;
}

.backlinks-empty {
  @apply m-0 text-xs;
  color: var(--p-text-muted-color);
}

.backlinks-list {
  @apply m-0 flex list-none flex-col gap-1.5 p-0;
}

.backlink {
  @apply flex w-full cursor-pointer flex-col gap-0.5 rounded-lg px-3 py-2 text-left;
  font: inherit;
  border: 1px solid var(--p-content-border-color);
  background-color: var(--p-content-background);
  color: var(--p-text-color);
}

.backlink:hover:not(:disabled) {
  background-color: var(--p-content-hover-background);
}

.backlink:disabled {
  cursor: default;
  opacity: 0.75;
}

.backlink-title {
  @apply text-[13px] font-medium;
}

.backlink-where {
  @apply text-[11px];
  color: var(--p-text-muted-color);
}

.linked-notes {
  @apply flex flex-wrap gap-1.5;
}

.linked-note {
  @apply inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[13px] font-medium no-underline;
  background-color: var(--p-highlight-background);
  color: var(--p-highlight-color);
}

.linked-note .pi {
  font-size: 0.7rem;
}
</style>
