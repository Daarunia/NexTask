<template>
  <div class="note-list" data-testid="note-list">
    <label class="note-search">
      <i class="pi pi-search" aria-hidden="true"></i>
      <input
        ref="searchInput"
        v-model="search"
        data-testid="note-search"
        type="text"
        autocomplete="off"
        spellcheck="false"
        :placeholder="t('notes.search')"
        :aria-label="t('notes.search')"
      />
    </label>

    <p v-if="!groups.length" data-testid="note-no-match" class="note-no-match">{{ t('notes.noMatch') }}</p>

    <div v-else class="note-groups">
      <section v-for="group in groups" :key="group.key" class="note-group" :aria-label="group.label">
        <h2 class="note-group-title">{{ group.label }}</h2>
        <ul class="note-items">
          <li v-for="note in group.notes" :key="note.id">
            <button
              type="button"
              data-testid="note-row"
              :data-note-id="note.id"
              :class="['note-row', { on: note.id === selectedId }]"
              :aria-current="note.id === selectedId ? 'true' : undefined"
              @click="emit('select', note.id)"
            >
              <span class="note-row-head">
                <span data-testid="note-row-title" class="note-row-title">{{ note.title }}</span>
                <i v-if="note.isPinned" class="pi pi-thumbtack note-pin" :aria-label="t('notes.pinned')"></i>
              </span>
              <span v-if="excerpts.get(note.id)" class="note-row-excerpt">{{ excerpts.get(note.id) }}</span>
              <span class="note-row-meta">
                <span>{{ updatedLabel(note) }}</span>
                <span aria-hidden="true">·</span>
                <span data-testid="note-row-mentions">{{ mentionLabel(note) }}</span>
              </span>
            </button>
          </li>
        </ul>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Note } from '../../types/note.types'
import { normalizeSearchText } from '../../utils/search.helper'
import { useSearchShortcut } from '../../utils/searchShortcut.helper'
import { shortDateLabel } from '../../utils/date.helper'
import { descriptionExcerpt } from '@core/shared/description.helper'

/**
 * Volet gauche de la page Notes : notes épinglées puis les autres, des plus
 * récemment modifiées aux plus anciennes, avec un extrait, la date de
 * modification et le nombre de tâches qui les mentionnent. La recherche
 * locale porte sur le titre et le contenu (sans casse ni accents).
 */

/** Longueur de l'extrait affiché sous le titre. */
const EXCERPT_LENGTH = 90

const props = defineProps<{
  notes: Note[] // toutes les notes, dans leur ordre
  selectedId: number | null
}>()

const emit = defineEmits<{
  select: [id: number]
}>()

// Texte recherché, gardé par la page pour être vidé à la création d'une note
const search = defineModel<string>('search', { default: '' })

// Champ de recherche, focalisé par Ctrl+F
const searchInput = ref<HTMLInputElement | null>(null)
useSearchShortcut(searchInput)

const { t } = useI18n()

const query = computed(() => normalizeSearchText(search.value))

const shown = computed(() =>
  query.value
    ? props.notes.filter((note) => normalizeSearchText(`${note.title} ${note.content}`).includes(query.value))
    : props.notes,
)

// Épinglées d'abord, chaque groupe absent s'il est vide
const groups = computed(() => {
  const pinned = shown.value.filter((note) => note.isPinned)
  const others = shown.value.filter((note) => !note.isPinned)
  return [
    { key: 'pinned', label: t('notes.pinnedGroup'), notes: pinned },
    { key: 'others', label: pinned.length ? t('notes.othersGroup') : t('notes.allGroup'), notes: others },
  ].filter((group) => group.notes.length)
})

// Extrait d'une ligne, sans syntaxe Markdown
const excerpts = computed(
  () =>
    new Map(
      props.notes.map((note) => [note.id, descriptionExcerpt(note.content, EXCERPT_LENGTH).replaceAll('\n', ' ')]),
    ),
)

/**
 * Date de dernière modification d'une note, au format des cartes
 * @param note Note
 */
function updatedLabel(note: Note): string {
  return shortDateLabel(new Date(note.updatedAt), new Date())
}

/**
 * Nombre de tâches qui mentionnent une note
 * @param note Note
 */
function mentionLabel(note: Note): string {
  return note.mentionCount
    ? t('notes.mentionCount', { count: note.mentionCount }, note.mentionCount)
    : t('notes.noMention')
}
</script>

<style scoped>
@reference "tailwindcss";

.note-list {
  @apply flex min-h-0 flex-1 flex-col gap-2.5;
}

.note-search {
  @apply flex h-8 shrink-0 items-center gap-2 rounded-md pr-2 pl-2.5 text-[13px];
  border: 1px solid var(--p-form-field-border-color);
  background-color: var(--p-form-field-background);
  color: var(--p-text-muted-color);
  cursor: text;
}

.note-search:focus-within {
  border-color: var(--p-primary-color);
}

.note-search .pi {
  font-size: 0.875rem;
}

.note-search input {
  @apply min-w-0 flex-1 border-0 bg-transparent outline-none;
  font: inherit;
  color: var(--p-text-color);
}

.note-search input::placeholder {
  color: var(--p-text-muted-color);
}

.note-no-match {
  @apply px-1 text-[13px];
  color: var(--p-text-muted-color);
}

.note-groups {
  @apply flex min-h-0 flex-col gap-3 overflow-y-auto;
}

.note-group-title {
  @apply m-0 px-1.5 text-[11px] font-semibold tracking-wide uppercase;
  color: var(--p-text-muted-color);
}

.note-items {
  @apply m-0 mt-1 flex list-none flex-col gap-0.5 p-0;
}

.note-row {
  @apply flex w-full cursor-pointer flex-col gap-0.5 rounded-md border-0 bg-transparent px-2 py-2 text-left;
  font: inherit;
  color: var(--p-text-color);
}

.note-row:hover {
  background-color: var(--p-content-hover-background);
}

.note-row.on {
  background-color: var(--p-highlight-background);
}

.note-row-head {
  @apply flex items-center justify-between gap-2;
}

.note-row-title {
  @apply min-w-0 truncate text-sm font-medium;
}

.note-pin {
  font-size: 0.75rem;
  color: var(--p-primary-color);
}

.note-row-excerpt {
  @apply truncate text-xs;
  color: var(--p-text-muted-color);
}

.note-row-meta {
  @apply flex gap-1.5 text-[11px];
  color: var(--p-text-muted-color);
}
</style>
