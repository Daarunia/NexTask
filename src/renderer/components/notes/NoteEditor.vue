<template>
  <!-- data-autosave : la fenêtre masquée n'est libérée qu'une fois tout enregistré (cf. windowIdle.helper) -->
  <section
    data-testid="note-editor"
    :data-note-id="note.id"
    :data-autosave="status"
    :class="['note-editor', { compact: !withBacklinks }]"
  >
    <div class="note-editor-head">
      <input
        ref="titleInput"
        v-model="title"
        data-testid="note-title-input"
        type="text"
        spellcheck="false"
        :class="['note-title', { invalid: !!titleError }]"
        :maxlength="NOTE_TITLE_MAX_LENGTH"
        :aria-label="t('notes.titleLabel')"
        :aria-invalid="!!titleError"
        :aria-describedby="titleError ? errorId : undefined"
        @input="onTitleInput"
        @keydown.enter.prevent="flush"
        @keydown.esc.prevent.stop="revertTitle"
      />
      <div class="note-actions">
        <Button
          data-testid="btn-note-copy-mention"
          icon="pi pi-link"
          :aria-label="t('notes.copyMention')"
          v-tooltip.bottom="t('notes.copyMention')"
          severity="secondary"
          text
          rounded
          @click="copyMention"
        />
        <Button
          data-testid="btn-note-pin"
          icon="pi pi-thumbtack"
          :aria-label="note.isPinned ? t('notes.unpin') : t('notes.pin')"
          :aria-pressed="note.isPinned"
          v-tooltip.bottom="note.isPinned ? t('notes.unpin') : t('notes.pin')"
          :severity="note.isPinned ? undefined : 'secondary'"
          text
          rounded
          @click="togglePin"
        />
        <Button
          v-if="withActions"
          icon="pi pi-ellipsis-h"
          data-testid="btn-note-menu"
          :aria-label="t('notes.actions')"
          :title="t('notes.actions')"
          aria-haspopup="true"
          severity="secondary"
          text
          rounded
          @click="toggleMenu"
        />
      </div>
    </div>
    <Message
      v-if="titleError"
      :id="errorId"
      data-testid="note-title-error"
      class="note-error"
      severity="error"
      size="small"
      variant="simple"
    >
      {{ titleError }}
    </Message>
    <div class="note-meta">
      <span data-testid="note-updated">{{ t('notes.updated', { date: updatedLabel }) }}</span>
      <span aria-hidden="true">·</span>
      <!-- <output> porte le rôle status, l'état est annoncé sans déplacer le focus -->
      <output data-testid="note-save-status" :data-status="status" :class="['saved', `is-${status}`]">
        <i v-if="status === 'saved'" class="pi pi-check" aria-hidden="true"></i>
        {{ statusLabel }}
      </output>
    </div>

    <div class="note-body">
      <component
        :is="KanbanMarkdownEditor"
        v-if="KanbanMarkdownEditor"
        :id="`note-${note.id}-content`"
        :label="t('notes.content')"
        testId="note-content"
        :placeholder="t('notes.contentPlaceholder')"
        :modelValue="content"
        :startInPreview="!!note.content.trim()"
        :currentNoteId="note.id"
        fill
        @update:modelValue="onContent"
      />
      <NoteBacklinks v-if="withBacklinks" :noteId="note.id" class="note-backlinks" />
    </div>

    <Menu v-if="withActions" ref="menu" :model="menuItems" popup data-testid="note-menu" />
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useId, watch } from 'vue'
import type { Component } from 'vue'
import Button from 'primevue/button'
import Menu from 'primevue/menu'
import Message from 'primevue/message'
import { useI18n } from 'vue-i18n'
import NoteBacklinks from './NoteBacklinks.vue'
import { useNoteStore } from '../../stores/Note'
import type { Note, NoteChanges } from '../../types/note.types'
import { getLogger } from '../../utils/logger'
import { useErrorToast, useSuccessToast } from '../../utils/toast.helper'
import { shortDateLabel } from '../../utils/date.helper'
import { mergeNoteDraft, type NoteText } from '../../utils/noteDraft.helper'
import { NOTE_TITLE_MAX_LENGTH } from '@core/shared/note.constants'
import { noteMention } from '@core/shared/note.helper'

/**
 * Édition d'une note : titre, contenu Markdown (où `[[` mentionne une autre
 * note) et épinglage. Le titre et le contenu s'enregistrent seuls, 600 ms
 * après la dernière modification ; l'épinglage part tout de suite.
 *
 * Utilisé par la page Notes (avec les mentions et le menu ⋯) et par le volet
 * d'aperçu (cf. NotePeek). Recréé à chaque changement de note (`key` du
 * parent), son démontage envoie tout de suite les modifications en attente,
 * comme la fermeture de la fenêtre (cf. api.patchOnUnload). Un titre vide
 * n'est pas envoyé, l'erreur s'affiche sous le champ et le contenu continue
 * de s'enregistrer.
 *
 * Une modification venue d'ailleurs (assistant IA) remplace les champs sans
 * saisie en attente, et ne touche pas à ceux en cours de saisie.
 */

/** Délai entre la dernière modification et l'enregistrement. */
const SAVE_DELAY = 600

const props = withDefaults(
  defineProps<{
    note: Note // note du cache, le brouillon vit ici
    autofocusTitle?: boolean // curseur placé dans le titre, texte sélectionné (nouvelle note)
    withBacklinks?: boolean // tâches et notes qui la mentionnent, à droite (page Notes)
    withActions?: boolean // menu ⋯ (suppression)
  }>(),
  { autofocusTitle: false, withBacklinks: false, withActions: true },
)

const emit = defineEmits<{
  delete: [target: HTMLElement | undefined] // bouton ⋯, ancre de la confirmation
  focused: [] // le titre a reçu le focus demandé par `autofocusTitle`
}>()

// Éditeur Markdown chargé à la demande, comme dans le dialogue de tâche
const KanbanMarkdownEditor = shallowRef<Component | null>(null)

const logger = getLogger()
const store = useNoteStore()
const showError = useErrorToast()
const showSuccess = useSuccessToast()
const { t } = useI18n()
const errorId = useId()

const titleInput = ref<HTMLInputElement | null>(null)
const menu = ref()
let menuTarget: HTMLElement | undefined

// Brouillon affiché
const title = ref(props.note.title)
const content = ref(props.note.content)
const titleError = ref('')

// État de l'enregistrement
const status = ref<'saved' | 'saving' | 'error'>('saved')
let confirmed: NoteText = snapshotOf(props.note) // dernier état accepté par le serveur
let confirmedAt = props.note.updatedAt // date de cet état
let expected: NoteText = confirmed // état du serveur une fois les requêtes en cours terminées
let timer: ReturnType<typeof setTimeout> | undefined
let queue: Promise<void> = Promise.resolve()
let inFlight = 0
let failed = false
let discarded = false

const statusLabel = computed(() => {
  if (status.value === 'saving') return t('notes.saving')
  if (status.value === 'error') return t('notes.notSaved')
  return t('notes.saved')
})

const updatedLabel = computed(() => shortDateLabel(new Date(props.note.updatedAt), new Date()))

// Calculé pour suivre la langue de l'interface
const menuItems = computed(() => [
  {
    label: t('common.delete'),
    icon: 'pi pi-trash',
    class: 'note-menu-danger',
    // Après la fermeture du menu, pour que la confirmation ne soit pas refermée aussitôt
    command: () => setTimeout(() => emit('delete', menuTarget)),
  },
])

/**
 * Contenu d'une note renvoyée par le serveur
 * @param note Note
 */
function snapshotOf(note: Note): NoteText {
  return { title: note.title, content: note.content }
}

/**
 * Modification à envoyer pour amener le serveur au brouillon
 * @param base État supposé du serveur
 * @returns Les champs changés (vide si rien à envoyer) et le motif de refus du titre
 */
function changesFrom(base: NoteText): { changes: NoteChanges; problem: string } {
  const changes: NoteChanges = {}
  const cleanTitle = title.value.trim()
  const problem = cleanTitle ? '' : t('notes.titleRequired')
  if (!problem && cleanTitle !== base.title) changes.title = cleanTitle
  if (content.value !== base.content) changes.content = content.value
  return { changes, problem }
}

/**
 * Reprend dans le brouillon une note modifiée ailleurs. Sans cela, la
 * prochaine saisie renverrait l'ancien contenu entier par-dessus.
 * Attend la fin des enregistrements en cours (cf. send), et ignore une
 * lecture plus ancienne que le dernier état accepté.
 * @param note Note du serveur
 */
function adoptServerNote(note: Note) {
  if (discarded || inFlight > 0 || note.updatedAt < confirmedAt) return
  const server = snapshotOf(note)
  const merged = mergeNoteDraft({ title: title.value, content: content.value }, expected, server)
  title.value = merged.title
  content.value = merged.content
  confirmed = server
  confirmedAt = note.updatedAt
  expected = server
}

watch(() => props.note, adoptServerNote)

/**
 * Met à jour l'indicateur d'enregistrement
 */
function refreshStatus() {
  if (timer !== undefined || inFlight > 0) status.value = 'saving'
  else if (failed || titleError.value) status.value = 'error'
  else status.value = 'saved'
}

/**
 * Programme l'enregistrement après la dernière modification
 */
function schedule() {
  if (discarded) return
  clearTimeout(timer)
  timer = setTimeout(() => void flush(), SAVE_DELAY)
  refreshStatus()
}

/**
 * Envoie tout de suite les modifications en attente (changement de note,
 * départ de la page, fermeture de l'aperçu). Ne lève jamais.
 * @returns Promesse résolue une fois toutes les requêtes terminées
 */
function flush(): Promise<void> {
  clearTimeout(timer)
  timer = undefined
  if (discarded) return queue

  const { changes, problem } = changesFrom(expected)
  titleError.value = problem
  if (Object.keys(changes).length) {
    const id = props.note.id
    expected = { title: changes.title ?? expected.title, content: changes.content ?? expected.content }
    inFlight++
    queue = queue.then(() => send(id, changes))
  }
  refreshStatus()
  return queue
}

/**
 * Envoie une modification, après celles déjà parties
 * @param id Id de la note
 * @param changes Champs changés
 */
async function send(id: number, changes: NoteChanges) {
  let saved: Note | undefined
  try {
    saved = await store.updateNote(id, changes)
    confirmed = snapshotOf(saved)
    confirmedAt = saved.updatedAt
    failed = false
  } catch (error) {
    // Le serveur n'a rien écrit, la prochaine modification renverra tout ce qui manque
    expected = confirmed
    failed = true
    logger.error(`Enregistrement automatique de la note ${id} impossible :`, error)
    if (!discarded) showError(t('notes.saveFailed'), t('notes.saveFailedDetail'))
  } finally {
    inFlight--
  }
  // Champs modifiés ailleurs pendant l'enregistrement
  if (saved) adoptServerNote(saved)
  refreshStatus()
}

/**
 * Envoie les modifications pas encore acceptées pendant la fermeture de la
 * fenêtre, les requêtes en cours pouvant être coupées
 */
function flushOnUnload() {
  clearTimeout(timer)
  timer = undefined
  if (discarded) return
  const { changes } = changesFrom(confirmed)
  if (Object.keys(changes).length) store.updateNoteOnUnload(props.note.id, changes)
}

/**
 * Fenêtre masquée (fermeture vers la zone de notification), la page reste
 * en vie et enregistre normalement
 */
function onVisibilityChange() {
  if (document.visibilityState === 'hidden') void flush()
}

/**
 * Abandonne les modifications en attente (note sur le point d'être supprimée)
 */
function discard() {
  discarded = true
  clearTimeout(timer)
  timer = undefined
}

function onTitleInput() {
  titleError.value = ''
  schedule()
}

/**
 * Échap dans le titre, retour au dernier titre enregistré
 */
function revertTitle() {
  title.value = confirmed.title
  titleError.value = ''
  schedule()
  titleInput.value?.blur()
}

/**
 * Nouveau contenu émis par l'éditeur Markdown
 * @param value Contenu Markdown
 */
function onContent(value: string) {
  content.value = value
  schedule()
}

/**
 * Épingle ou désépingle la note, tout de suite
 */
async function togglePin() {
  try {
    await store.updateNote(props.note.id, { isPinned: !props.note.isPinned })
  } catch {
    showError(t('notes.saveFailed'), t('notes.saveFailedDetail'))
  }
}

/**
 * Copie la mention de la note, à coller dans une description de tâche
 */
async function copyMention() {
  try {
    await navigator.clipboard.writeText(noteMention(props.note.id, title.value.trim() || props.note.title))
    showSuccess(t('notes.mentionCopied'))
  } catch (error) {
    logger.warn('Copie de la mention impossible :', error)
  }
}

/**
 * Ouvre le menu ⋯, ancré sur son bouton
 * @param event Clic sur le bouton
 */
function toggleMenu(event: MouseEvent) {
  menuTarget = event.currentTarget as HTMLElement
  menu.value?.toggle(event)
}

/**
 * Place le curseur dans le titre et le sélectionne
 */
async function focusTitle() {
  await nextTick()
  titleInput.value?.focus()
  titleInput.value?.select()
}

onMounted(async () => {
  globalThis.addEventListener('beforeunload', flushOnUnload)
  document.addEventListener('visibilitychange', onVisibilityChange)
  if (props.autofocusTitle) {
    await focusTitle()
    emit('focused')
  }
  KanbanMarkdownEditor.value ??= (await import('../kanban/KanbanMarkdownEditor.vue')).default
})

onBeforeUnmount(() => {
  globalThis.removeEventListener('beforeunload', flushOnUnload)
  document.removeEventListener('visibilitychange', onVisibilityChange)
  void flush()
})

defineExpose({ flush, discard, focusTitle })
</script>

<style scoped>
@reference "tailwindcss";

.note-editor {
  @apply flex h-full min-h-0 flex-col gap-2;
  padding: 22px 32px 24px;
}

.note-editor.compact {
  padding: 0;
}

.note-editor-head {
  @apply flex items-start gap-3;
}

/* Titre en grand, champ sans cadre souligné au survol et au focus */
.note-title {
  @apply min-w-0 flex-1 border-0 bg-transparent px-0 py-0.5 text-2xl font-bold outline-none;
  font-family: inherit;
  color: var(--p-text-color);
  border-bottom: 2px solid transparent;
}

.note-title:hover {
  border-bottom-color: var(--p-content-border-color);
}

.note-title:focus {
  border-bottom-color: var(--p-primary-color);
}

.note-title.invalid {
  border-bottom-color: var(--p-red-500);
}

.compact .note-title {
  @apply text-xl;
}

.note-actions {
  @apply flex shrink-0 items-center gap-0.5;
}

.note-meta {
  @apply flex items-center gap-1.5 text-xs;
  color: var(--p-text-muted-color);
}

.saved {
  @apply inline-flex items-center gap-1;
}

.saved .pi {
  font-size: 0.7rem;
}

.saved.is-error {
  color: var(--p-red-500);
}

.note-body {
  @apply mt-2 flex min-h-0 flex-1 gap-6;
}

.compact .note-body {
  @apply flex-col;
}

.note-backlinks {
  @apply w-64 shrink-0 overflow-y-auto;
}
</style>
