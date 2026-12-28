<template>
  <!-- Fenêtre d'ajout rapide (raccourci global) : sa hauteur suit ce formulaire -->
  <form ref="formRef" data-testid="quick-add" class="quick-add" @submit.prevent="submit" @keydown.esc.prevent="close">
    <div class="flex items-center gap-3">
      <i class="pi pi-plus-circle quick-add-icon" aria-hidden="true"></i>
      <InputText
        ref="inputRef"
        v-model="title"
        data-testid="quick-add-title"
        :aria-label="t('quickAdd.titleLabel')"
        :placeholder="t('quickAdd.placeholder')"
        :maxlength="LABEL_MAX_LENGTH"
        :disabled="saving"
        autofocus
        class="flex-1"
      />
    </div>

    <!-- Date, heure, répétition et tags reconnus dans la saisie. Un clic en écarte un, son texte reste dans le titre -->
    <ul
      v-if="chips.length"
      data-testid="quick-add-chips"
      :aria-label="t('quickAdd.detections')"
      class="quick-add-chips"
    >
      <li v-for="chip in chips" :key="chip.key" class="max-w-full">
        <button
          type="button"
          data-testid="quick-add-chip"
          :data-kind="chip.kind"
          class="quick-add-chip"
          :aria-label="t('quickAdd.dismiss', { source: chip.source, label: chip.label })"
          :title="t('quickAdd.dismiss', { source: chip.source, label: chip.label })"
          :disabled="saving"
          @click="dismiss(chip.key)"
        >
          <TagChip v-if="chip.kind === 'tag'" :tagId="chip.tagId" :name="chip.label" size="small" />
          <template v-else>
            <i :class="['pi text-xs', CHIP_ICONS[chip.kind]]" aria-hidden="true"></i>
            <span class="truncate">{{ chip.label }}</span>
          </template>
          <i class="pi pi-times quick-add-chip-remove" aria-hidden="true"></i>
        </button>
      </li>
    </ul>

    <!-- Tableau de la tâche, le dernier affiché par défaut. Ceux sans colonne ne sont pas proposés -->
    <SelectButton
      v-if="boards.length > 1"
      v-model="boardId"
      data-testid="quick-add-board"
      :aria-label="t('quickAdd.boardLabel')"
      :options="boards"
      optionLabel="name"
      optionValue="id"
      :allowEmpty="false"
      size="small"
      class="flex-wrap"
    >
      <template #option="{ option }">
        <span class="quick-add-board">
          <BoardDot :color="option.color" />
          <span>{{ option.name }}</span>
        </span>
      </template>
    </SelectButton>

    <!-- Colonne de la tâche dans ce tableau, la première par défaut -->
    <SelectButton
      v-if="stages.length > 1"
      v-model="stageId"
      data-testid="quick-add-stage"
      :aria-label="t('quickAdd.stageLabel')"
      :options="stages"
      optionLabel="name"
      optionValue="id"
      :allowEmpty="false"
      size="small"
      class="flex-wrap"
    />

    <!-- Modèle de checklist facultatif, en boutons comme les colonnes : la fenêtre suit la
         hauteur du formulaire, une liste déroulante y serait coupée. Un second clic le retire -->
    <div v-if="templates.length" class="flex items-start gap-2">
      <i class="pi pi-check-square quick-add-muted mt-1.5" :title="t('quickAdd.templateLabel')" aria-hidden="true"></i>
      <SelectButton
        v-model="templateId"
        data-testid="quick-add-template"
        :aria-label="t('quickAdd.templateLabel')"
        :options="templates"
        optionLabel="name"
        optionValue="id"
        size="small"
        class="flex-wrap"
      />
    </div>

    <p v-if="error" data-testid="quick-add-error" class="quick-add-error text-sm">{{ error }}</p>
    <div v-else class="quick-add-muted text-xs">
      <p v-if="!chips.length" data-testid="quick-add-smart-hint">{{ t('quickAdd.smartHint') }}</p>
      <p>{{ t('quickAdd.hint') }}</p>
    </div>
  </form>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import InputText from 'primevue/inputtext'
import SelectButton from 'primevue/selectbutton'
import BoardDot from '../components/BoardDot.vue'
import TagChip from '../components/TagChip.vue'
import { useStageStore } from '../stores/Stage'
import { useBoardStore } from '../stores/Board'
import { useSettingsStore } from '../stores/Settings'
import { useTagStore } from '../stores/Tag'
import { useTaskStore } from '../stores/Task'
import { useChecklistTemplateStore } from '../stores/ChecklistTemplate'
import type { Board } from '../types/board.types'
import type { ChecklistTemplate } from '../types/checklistTemplate.types'
import { currentLocale } from '../i18n'
import { httpStatus } from '../utils/api.helper'
import { shortDateLabel, shortDayLabel, timeLabel } from '../utils/date.helper'
import { getLogger } from '../utils/logger'
import {
  type QuickAddFragment,
  type QuickAddKind,
  parseQuickAdd,
  uniqueFragments,
} from '../utils/quickAddParser.helper'
import { describeRecurrenceInput } from '../utils/recurrence.helper'
import { sameTagName } from '../utils/tag.helper'
import { LABEL_MAX_LENGTH } from '@core/shared/validation.constants'
import { useI18n } from 'vue-i18n'

const logger = getLogger()
const stageStore = useStageStore()
const boardStore = useBoardStore()
const taskStore = useTaskStore()
const tagStore = useTagStore()
const templateStore = useChecklistTemplateStore()
const settings = useSettingsStore()
const { t } = useI18n()

const formRef = ref<HTMLFormElement | null>(null)
const inputRef = ref<{ $el: HTMLInputElement } | null>(null)
const title = ref('')
// Tableaux proposés, ceux qui ont au moins une colonne, et tableau choisi.
// Celui-ci reste null si les tableaux n'ont pas pu être chargés, toutes les
// colonnes sont alors proposées
const boards = ref<Board[]>([])
const boardId = ref<number | null>(null)
const stageId = ref<number | null>(null)
const templates = ref<ChecklistTemplate[]>([])
const templateId = ref<number | null>(null)
const saving = ref(false)
const error = ref('')

// Icône des éléments reconnus, les tags ayant leur propre chip
const CHIP_ICONS: Record<Exclude<QuickAddKind, 'tag'>, string> = {
  date: 'pi-calendar',
  time: 'pi-clock',
  recurrence: 'pi-sync',
}

// Éléments reconnus à tort, laissés dans le titre
const dismissed = ref<ReadonlySet<string>>(new Set())

/**
 * Lit la saisie : titre, date, tags et répétition
 * @param now Maintenant
 */
function readEntry(now: Date) {
  return parseQuickAdd(title.value, {
    locale: currentLocale(),
    now,
    tagNames: tagStore.getAllTags.map((tag) => tag.name),
    dismissed: dismissed.value,
  })
}

/** Élément reconnu, tel qu'affiché sous le champ. */
interface Chip extends Pick<QuickAddFragment, 'kind' | 'key' | 'source'> {
  label: string
  tagId?: number
}

/** Éléments reconnus dans la saisie, relus à chaque frappe, un tag répété n'étant affiché qu'une fois */
const chips = computed<Chip[]>(() => {
  const now = new Date()
  const { fragments, startDate, recurrence } = readEntry(now)
  const has = (kind: QuickAddKind) => fragments.some((fragment) => fragment.kind === kind)

  /** Valeur retenue pour un élément. Le jour et l'heure ne sont pas répétés s'ils ont chacun leur chip */
  function labelOf({ kind, source, tag }: QuickAddFragment): string {
    if (kind === 'tag') return tag ?? source
    if (!startDate) return source
    if (kind === 'date') return has('time') ? shortDayLabel(startDate, now) : shortDateLabel(startDate, now)
    if (kind === 'time') return has('date') || recurrence ? timeLabel(startDate) : shortDateLabel(startDate, now)
    if (!recurrence) return source
    const rule = describeRecurrenceInput(recurrence, startDate)
    return has('date') ? rule : `${rule} · ${shortDayLabel(startDate, now)}`
  }

  return uniqueFragments(fragments).map((fragment) => ({
    kind: fragment.kind,
    key: fragment.key,
    source: fragment.source,
    label: labelOf(fragment),
    tagId: tagStore.getAllTags.find((tag) => sameTagName(tag.name, fragment.tag ?? ''))?.id,
  }))
})

/**
 * Écarte un élément reconnu à tort : son texte reste dans le titre
 * @param key Clé de l'élément
 */
function dismiss(key: string) {
  dismissed.value = new Set([...dismissed.value, key])
  error.value = ''
  // Le bouton cliqué disparaît, le focus revient à la saisie
  focusTitle()
}

// Une saisie vidée repart de zéro, et un message d'erreur ne survit pas à une correction
watch(title, (value) => {
  if (!value.trim()) dismissed.value = new Set()
  error.value = ''
})

/** Place le curseur dans le champ du titre. */
function focusTitle() {
  nextTick(() => inputRef.value?.$el.focus())
}

/** Ferme la fenêtre (Échap, tâche ajoutée). */
function close() {
  globalThis.quickAdd.close()
}

/**
 * Colonnes proposées, celles du tableau choisi dans leur ordre (toutes si les
 * tableaux n'ont pas pu être chargés)
 */
const stages = computed(() =>
  boardId.value === null
    ? [...stageStore.getAllStages].sort((a, b) => a.position - b.position || a.id - b.id)
    : stageStore.getStagesOfBoard(boardId.value),
)

// Changer de tableau présélectionne sa première colonne
watch(boardId, () => {
  stageId.value = stages.value[0]?.id ?? null
})

/**
 * Colonnes, chargées en parallèle des tableaux. Sans elles, la tâche peut
 * encore être ajoutée, car le serveur la met dans la première colonne.
 * @returns Vrai si les colonnes sont chargées
 */
async function loadStages(): Promise<boolean> {
  try {
    await stageStore.loadAllStages()
    return true
  } catch (err) {
    logger.error('Ajout rapide : colonnes non chargées, la tâche ira dans la première colonne', err)
    return false
  }
}

/**
 * Tableaux, chargés en parallèle des colonnes. Sans eux, toutes les colonnes
 * sont proposées, comme avant les tableaux.
 * @returns Vrai si les tableaux sont chargés
 */
async function loadBoards(): Promise<boolean> {
  try {
    await boardStore.loadAllBoards()
    return true
  } catch (err) {
    logger.error('Ajout rapide : tableaux non chargés, toutes les colonnes sont proposées', err)
    return false
  }
}

/**
 * Tableaux et colonnes proposés, avec la présélection du dernier tableau
 * affiché dans la fenêtre principale (paramètre `lastBoardId`, relu à chaque
 * ouverture car la fenêtre est recréée), puis de sa première colonne. Un
 * tableau sans colonne n'est pas proposé, le premier qui en a une le remplace.
 */
async function loadPlaces() {
  const [stagesLoaded, boardsLoaded] = await Promise.all([loadStages(), loadBoards(), settings.whenLoaded()])
  if (!stagesLoaded) return

  if (boardsLoaded) {
    boards.value = boardStore.getAllBoards.filter((board) => stageStore.getStagesOfBoard(board.id).length)
    const preferred = boards.value.find((board) => board.id === boardStore.current?.id) ?? boards.value[0]
    boardId.value = preferred?.id ?? null
  }
  stageId.value = stages.value[0]?.id ?? null
}

/**
 * Modèles de checklist proposés, ceux qui ont au moins un point. Sans eux, la
 * tâche s'ajoute sans checklist, comme avant.
 */
async function loadTemplates() {
  try {
    await templateStore.loadAllTemplates()
    templates.value = templateStore.getAllTemplates.filter((template) => template.items.length)
  } catch (err) {
    logger.error('Ajout rapide : modèles de checklist non chargés, choix masqué', err)
  }
}

/** Tags existants, pour les rapprocher de la saisie. Sans eux, le serveur rapproche encore les noms. */
async function loadTags() {
  try {
    await tagStore.loadAllTags()
  } catch (err) {
    logger.error('Ajout rapide : tags non chargés, ceux de la saisie sont affichés sans leur couleur', err)
  }
}

/**
 * Crée la tâche, prévient la fenêtre principale (qui l'affiche sans recharger)
 * puis ferme la fenêtre. En cas d'échec, la saisie est gardée pour réessayer.
 * Une saisie sans titre une fois la date et les tags retirés n'est pas envoyée.
 */
async function submit() {
  if (!title.value.trim() || saving.value) return

  const { title: taskTitle, startDate, tags, recurrence } = readEntry(new Date())
  if (!taskTitle) {
    error.value = t('quickAdd.titleMissing')
    return
  }

  saving.value = true
  error.value = ''

  try {
    const place = {
      stageId: stageId.value ?? undefined,
      boardId: boardId.value ?? undefined,
      checklistTemplateId: templateId.value ?? undefined,
    }
    const task = await taskStore.quickAddTask(taskTitle, place, {
      startDate: startDate ?? undefined,
      tags,
      recurrence: recurrence ?? undefined,
    })
    globalThis.quickAdd.notifyCreated(task)
    close()
  } catch (err) {
    error.value = httpStatus(err) === 409 ? t('quickAdd.noStage') : t('quickAdd.failed')
    saving.value = false
    focusTitle()
  }
}

// Hauteur de la fenêtre ajustée au formulaire (colonnes sur plusieurs lignes, message d'erreur)
const resizeObserver = new ResizeObserver(() => {
  if (formRef.value) globalThis.quickAdd.resize(formRef.value.offsetHeight)
})

onMounted(() => {
  if (formRef.value) resizeObserver.observe(formRef.value)
  globalThis.addEventListener('focus', focusTitle)
  focusTitle()
  void loadPlaces()
  void loadTemplates()
  void loadTags()
  // Chargés par la coquille dans la fenêtre principale (cf. AppShell), absente ici
  void settings.load()
})

onBeforeUnmount(() => {
  resizeObserver.disconnect()
  globalThis.removeEventListener('focus', focusTitle)
})
</script>

<style scoped>
@reference "tailwindcss";

/* Fenêtre sans cadre : la bordure du formulaire en tient lieu */
.quick-add {
  @apply flex flex-col gap-3 p-4;
  border: 1px solid var(--p-content-border-color);
  background-color: var(--p-surface-100);
}

.app-dark .quick-add {
  background-color: var(--p-surface-900);
}

.quick-add-icon {
  @apply text-xl;
  color: var(--p-primary-color);
}

/* Éléments reconnus dans la saisie, alignés sur le champ */
.quick-add-chips {
  @apply flex flex-wrap gap-1.5 pl-8;
}

.quick-add-chip {
  @apply inline-flex items-center gap-1.5 max-w-full px-2 py-0.5 rounded-md text-sm cursor-pointer;
  border: 1px solid var(--p-content-border-color);
  background-color: var(--p-content-background);
}

.quick-add-chip:hover,
.quick-add-chip:focus-visible {
  border-color: var(--p-primary-color);
}

.quick-add-chip-remove {
  font-size: 0.7rem;
  color: var(--p-text-muted-color);
}

/* Pastille et nom d'un tableau, dans son bouton */
.quick-add-board {
  @apply inline-flex items-center gap-1.5;
}

.quick-add-muted {
  color: var(--p-text-muted-color);
}

.quick-add-error {
  color: var(--p-red-500);
}
</style>
