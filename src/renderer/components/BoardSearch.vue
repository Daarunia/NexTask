<template>
  <div ref="root" class="board-search" data-testid="board-search" @focusin="onFocusIn" @focusout="onFocusOut">
    <div :class="['search-box', { 'is-focused': focused }]" @mousedown.self.prevent="input?.focus()">
      <i class="pi pi-search search-icon" aria-hidden="true"></i>

      <!-- Filtres rapides sur l'état des tâches (OU logique) -->
      <span v-for="status in boardFilter.statuses" :key="status" data-testid="search-status-chip" class="status-chip">
        <i :class="STATUS_ICONS[status]" aria-hidden="true"></i>
        <span class="truncate">{{ statusLabel(status) }}</span>
        <button
          type="button"
          data-testid="search-status-chip-remove"
          class="status-chip-remove"
          :aria-label="t('board.statusRemove', { name: statusLabel(status) })"
          @mousedown.prevent
          @click="boardFilter.removeStatus(status)"
        >
          <i class="pi pi-times"></i>
        </button>
      </span>

      <!-- Priorités du filtre (OU logique) -->
      <span
        v-for="priority in boardFilter.priorities"
        :key="priority"
        data-testid="search-priority-chip"
        class="status-chip"
      >
        <i :class="PRIORITY_ICONS[priority]" aria-hidden="true"></i>
        <span class="truncate">{{ priorityLabel(priority) }}</span>
        <button
          type="button"
          data-testid="search-priority-chip-remove"
          class="status-chip-remove"
          :aria-label="t('board.statusRemove', { name: priorityLabel(priority) })"
          @mousedown.prevent
          @click="boardFilter.removePriority(priority)"
        >
          <i class="pi pi-times"></i>
        </button>
      </span>

      <!-- Tags du filtre (OU logique) -->
      <TagChip
        v-for="tagId in boardFilter.tagIds"
        :key="tagId"
        data-testid="search-tag-chip"
        :tagId="tagId"
        size="small"
        removable
        removeTestId="search-tag-chip-remove"
        @remove="removeTag(tagId)"
      />

      <input
        ref="input"
        v-model="text"
        data-testid="search-input"
        class="search-input"
        role="combobox"
        autocomplete="off"
        spellcheck="false"
        :aria-label="t('board.searchLabel')"
        :aria-expanded="listOpen && items.length > 0"
        aria-controls="board-search-list"
        :aria-activedescendant="listOpen && activeItem ? optionId(activeItem) : undefined"
        :placeholder="hasChips ? '' : t('board.searchPlaceholder')"
        @focus="nameForm = null"
        @click="listDismissed = false"
        @keydown="onKeydown"
      />

      <span v-if="!focused && !boardFilter.isActive && !text" class="search-shortcut" aria-hidden="true">
        {{ shortcutLabel }}
      </span>

      <!-- Filtre actif : le DnD est désactivé, expliqué en infobulle -->
      <i
        v-if="boardFilter.isActive"
        v-tooltip.bottom="infoTooltip(t('board.filterDndHint'))"
        data-testid="filter-dnd-hint"
        class="pi pi-lock search-hint"
        :aria-label="t('board.filterDndHint')"
      ></i>

      <!-- Filtre actif pas encore enregistré, à garder sous un nom -->
      <button
        v-if="canSave"
        v-tooltip.bottom="infoTooltip(t('board.savedFilters.save'))"
        type="button"
        data-testid="search-save-filter"
        class="search-clear"
        :aria-label="t('board.savedFilters.save')"
        :aria-expanded="nameForm !== null && nameForm.filter === null"
        @mousedown.prevent
        @click="toggleSaveForm"
      >
        <i class="pi pi-bookmark"></i>
      </button>

      <button
        v-if="boardFilter.isActive || text"
        type="button"
        data-testid="search-clear"
        class="search-clear"
        :aria-label="t('board.searchClear')"
        @mousedown.prevent
        @click="clearAll"
      >
        <i class="pi pi-times"></i>
      </button>
    </div>

    <!-- Nom d'un filtre à enregistrer ou à renommer, à la place des suggestions -->
    <div v-if="nameForm" class="search-panel" @mousedown="keepFocus">
      <SavedFilterForm :key="nameForm.filter?.id ?? 'new'" :filter="nameForm.filter" @close="closeNameForm" />
    </div>

    <!-- Suggestions : recherche texte, filtres enregistrés, tags et tâches correspondants -->
    <div v-else-if="listOpen" class="search-panel" @mousedown.prevent>
      <!-- Portée, le tableau affiché ou tous les tableaux, s'il y en a plusieurs -->
      <div
        v-if="multiBoard"
        data-testid="search-scope"
        class="search-scope"
        role="group"
        :aria-label="t('boards.searchScope')"
        @keydown.esc.prevent.stop="backToInput"
      >
        <button
          type="button"
          data-testid="search-scope-board"
          :class="['scope-chip', { 'is-on': scope === 'board' }]"
          :aria-pressed="scope === 'board'"
          @mouseenter="titleIfTruncated"
          @click="setScope('board')"
        >
          {{ boardStore.current?.name }}
        </button>
        <button
          type="button"
          data-testid="search-scope-all"
          :class="['scope-chip', { 'is-on': scope === 'all' }]"
          :aria-pressed="scope === 'all'"
          @click="setScope('all')"
        >
          {{ t('boards.allBoards') }}
        </button>
      </div>

      <ul
        v-if="items.length"
        id="board-search-list"
        data-testid="search-list"
        class="search-list"
        role="listbox"
        :aria-label="t('board.searchLabel')"
      >
        <template v-for="(group, groupIndex) in groups" :key="group.kind">
          <li v-if="groupIndex > 0" class="search-separator" role="presentation"></li>
          <li v-if="group.label" class="search-group" role="presentation">{{ group.label }}</li>

          <!-- Filtre enregistré, ses actions à côté de l'option et non dedans : au survol, ou par
               Tab depuis l'option active. Vidé par la suppression de ses tags, il ne s'applique plus. -->
          <template v-if="group.kind === 'saved'">
            <li
              v-for="item in savedItems"
              :key="optionId(item)"
              role="presentation"
              data-testid="saved-filter-row"
              :class="['saved-row', { 'is-active': item === activeItem }]"
              @mouseenter="activeIndex = items.indexOf(item)"
              @keydown.esc.prevent.stop="backToInput"
            >
              <div
                :id="optionId(item)"
                data-testid="search-option-saved"
                :class="['saved-option', { 'is-empty': item.empty }]"
                role="option"
                :aria-selected="item === activeItem"
                :aria-disabled="item.empty || undefined"
                :aria-current="item.applied || undefined"
                :aria-label="item.label"
                :title="item.empty ? t('board.savedFilters.emptyHint') : undefined"
                @click="choose(item)"
              >
                <i :class="['pi option-icon', item.applied ? 'pi-check' : 'pi-bookmark']" aria-hidden="true"></i>
                <span class="truncate" @mouseenter="titleIfTruncated">{{ item.label }}</span>
                <span v-if="item.empty" class="option-meta">{{ t('board.savedFilters.empty') }}</span>
              </div>
              <span class="saved-actions">
                <button
                  v-if="canSave"
                  type="button"
                  data-testid="saved-filter-update"
                  :aria-label="t('board.savedFilters.update', { name: item.label })"
                  :title="t('board.savedFilters.update', { name: item.label })"
                  @click="updateSaved(item.filter)"
                >
                  <i class="pi pi-sync" aria-hidden="true"></i>
                </button>
                <button
                  type="button"
                  data-testid="saved-filter-rename"
                  :aria-label="t('board.savedFilters.rename', { name: item.label })"
                  :title="t('board.savedFilters.rename', { name: item.label })"
                  @click="startRename(item.filter)"
                >
                  <i class="pi pi-pencil" aria-hidden="true"></i>
                </button>
                <button
                  type="button"
                  data-testid="saved-filter-delete"
                  :aria-label="t('board.savedFilters.delete', { name: item.label })"
                  :title="t('board.savedFilters.delete', { name: item.label })"
                  @click="deleteSaved(item.filter)"
                >
                  <i class="pi pi-trash" aria-hidden="true"></i>
                </button>
              </span>
            </li>
          </template>

          <li
            v-for="item in group.kind === 'saved' ? [] : group.items"
            :id="optionId(item)"
            :key="optionId(item)"
            :data-testid="`search-option-${item.kind}`"
            :class="['search-option', { 'is-active': item === activeItem }]"
            role="option"
            :aria-selected="item === activeItem"
            :aria-label="item.label"
            @mouseenter="activeIndex = items.indexOf(item)"
            @click="choose(item)"
          >
            <template v-if="item.kind === 'text'">
              <i class="pi pi-search option-icon" aria-hidden="true"></i>
              <span class="truncate">{{ t('board.searchText', { query: item.label }) }}</span>
              <span class="option-meta">↵</span>
            </template>

            <template v-else-if="item.kind === 'status'">
              <i :class="[STATUS_ICONS[item.status], 'option-icon']" aria-hidden="true"></i>
              <span class="truncate">{{ item.label }}</span>
              <span class="option-meta">{{ item.count }}</span>
            </template>

            <template v-else-if="item.kind === 'priority'">
              <i :class="[PRIORITY_ICONS[item.priority], 'option-icon']" aria-hidden="true"></i>
              <span class="truncate">{{ item.label }}</span>
              <span class="option-meta">{{ item.count }}</span>
            </template>

            <template v-else-if="item.kind === 'tag'">
              <i class="pi pi-tag option-icon" aria-hidden="true"></i>
              <TagChip :tagId="item.id" size="small" />
            </template>

            <template v-else-if="item.kind === 'task'">
              <i class="pi pi-file option-icon" aria-hidden="true"></i>
              <span class="option-task">
                <span class="truncate">
                  <template v-for="(part, index) in highlightParts(item.label, terms)" :key="index">
                    <mark v-if="part.match">{{ part.text }}</mark>
                    <template v-else>{{ part.text }}</template>
                  </template>
                </span>
                <span v-if="item.excerpt" class="option-excerpt truncate">
                  <template v-for="(part, index) in highlightParts(item.excerpt, terms)" :key="index">
                    <mark v-if="part.match">{{ part.text }}</mark>
                    <template v-else>{{ part.text }}</template>
                  </template>
                </span>
              </span>
              <!-- Tâche d'un autre tableau, sa pastille et « Tableau · Colonne » -->
              <span v-if="item.board" data-testid="search-option-board" class="option-meta option-place">
                <BoardDot :color="item.board.color" />
                <span class="truncate">{{ item.board.name }} · {{ item.stage }}</span>
              </span>
              <span v-else class="option-meta truncate">{{ item.stage }}</span>
            </template>
          </li>
        </template>
      </ul>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import TagChip from './TagChip.vue'
import BoardDot from './BoardDot.vue'
import SavedFilterForm from './SavedFilterForm.vue'
import { useBoardFilterStore } from '../stores/BoardFilter'
import { useSavedFilterStore } from '../stores/SavedFilter'
import { useTaskStore } from '../stores/Task'
import { useBoardStore } from '../stores/Board'
import { useTagStore } from '../stores/Tag'
import { useStageStore } from '../stores/Stage'
import { useSettingsStore } from '../stores/Settings'
import { boardIdOf } from '../utils/planning.helper'
import { useErrorToast, useSuccessToast, useUndoToast } from '../utils/toast.helper'
import { compareTagNames } from '../utils/tag.helper'
import { infoTooltip, titleIfTruncated } from '../utils/tooltip.helper'
import {
  highlightParts,
  normalizeSearchText,
  searchTerms,
  taskHasStatus,
  taskMatchesFilter,
  taskMatchExcerpt,
  TASK_STATUSES,
  type TaskStatus,
} from '../utils/search.helper'
import { useSearchShortcut } from '../utils/searchShortcut.helper'
import { PRIORITY_ICONS } from '../constants/priority.constants'
import { PRIORITY_LEVELS, type PriorityLevel } from '@core/shared/task.constants'
import { hasCriteria, sameCriteria } from '@core/shared/savedFilter.helper'
import type { SavedFilter } from '../types/savedFilter.types'
import type { Tag } from '../types/tag.types'
import type { Board } from '../types/board.types'

/**
 * Barre de recherche globale du board, dans l'en-tête.
 *
 * Un seul champ : le texte filtre le board en direct (titre et description),
 * les tags choisis deviennent des chips (OU logique, ET avec le texte). La
 * liste propose de garder la recherche texte, les tags dont le nom correspond
 * et les tâches trouvées (ouvertes au clic). Avec `#`, seuls les tags sont
 * proposés et le board n'est pas filtré sur ce texte.
 *
 * Les filtres rapides (en retard, aujourd'hui, checklist à terminer, priorités) sont
 * proposés dès le focus, puis tant que la saisie correspond à leur nom. Ils
 * s'affichent en chips devant celles des tags.
 *
 * Le filtre actif s'enregistre sous un nom (signet de la barre). Les filtres
 * enregistrés sont proposés en tête, puis tant que la saisie correspond à leur
 * nom. En choisir un remplace tout le filtre courant.
 *
 * Avec plusieurs tableaux, deux puces en tête de la liste choisissent la
 * portée des tâches proposées et des compteurs des filtres rapides, le
 * tableau affiché (par défaut, à chaque ouverture) ou tous les tableaux. Une
 * tâche d'un autre tableau y bascule avant de s'ouvrir. Les tags proposés et
 * le filtre du board ne dépendent pas de la portée.
 */

/** Filtre enregistré proposé. */
interface SavedItem {
  kind: 'saved'
  id: number
  label: string
  filter: SavedFilter
  empty: boolean // plus aucun critère, ses tags ont été supprimés
  applied: boolean // mêmes critères que le filtre courant
}

type SearchItem =
  | { kind: 'text'; label: string }
  | SavedItem
  | { kind: 'status'; status: TaskStatus; label: string; count: number }
  | { kind: 'priority'; priority: PriorityLevel; label: string; count: number }
  | { kind: 'tag'; id: number; label: string }
  | { kind: 'task'; id: number; label: string; excerpt: string; stage: string; board: Board | null }

// Délai avant de filtrer le board sur le texte saisi
const SEARCH_DEBOUNCE_MS = 150
// Nombre maximal de tâches proposées
const MAX_TASK_SUGGESTIONS = 5

// Icône de chaque filtre rapide, dans la liste et sur sa chip
const STATUS_ICONS: Record<TaskStatus, string> = {
  overdue: 'pi pi-exclamation-circle',
  today: 'pi pi-calendar',
  upcoming: 'pi pi-calendar-plus',
  checklist: 'pi pi-check-square',
}

const { t } = useI18n()
const boardFilter = useBoardFilterStore()
const savedFilterStore = useSavedFilterStore()
const taskStore = useTaskStore()
const boardStore = useBoardStore()
const tagStore = useTagStore()
const stageStore = useStageStore()
const settings = useSettingsStore()
const showError = useErrorToast()
const showSuccess = useSuccessToast()
const showUndo = useUndoToast()

const root = ref<HTMLElement | null>(null)
const input = ref<HTMLInputElement | null>(null)
const text = ref(boardFilter.query)
const focused = ref(false)
const listDismissed = ref(false) // liste fermée par Échap ou un choix, rouverte à la frappe ou au clic
const activeIndex = ref(0)
// Saisie du nom d'un filtre, `filter` null pour enregistrer le filtre courant, fermée si null
const nameForm = ref<{ filter: SavedFilter | null } | null>(null)
// Portée des tâches proposées, remise au tableau affiché à chaque ouverture
const scope = ref<'board' | 'all'>('board')

const shortcutLabel = navigator.userAgent.includes('Mac') ? '⌘F' : 'Ctrl F'

// Saisie commençant par `#` : recherche de tag seulement
const tagMode = computed(() => text.value.trimStart().startsWith('#'))
const needle = computed(() => normalizeSearchText(tagMode.value ? text.value.trimStart().slice(1) : text.value))
const terms = computed(() => (tagMode.value ? [] : searchTerms(text.value)))

// Le Planning montre tous les tableaux : le tableau courant n'y est pas affiché, la recherche les couvre tous
const inPlanning = computed(() => settings.boardView === 'planning')

// Au moins une chip dans la barre, le texte d'aide du champ est alors masqué
const hasChips = computed(
  () => boardFilter.tagIds.length > 0 || boardFilter.statuses.length > 0 || boardFilter.priorities.length > 0,
)

// Portée proposée seulement s'il y a plusieurs tableaux, et hors du Planning
const multiBoard = computed(() => boardStore.getAllBoards.length > 1 && !inPlanning.value)

/**
 * Tâches actives de la portée choisie, toutes avec un seul tableau.
 */
const scopedTasks = computed(() => {
  const currentId = boardStore.current?.id
  if (!multiBoard.value || scope.value === 'all' || currentId === undefined) return taskStore.getAllTasks
  return taskStore.getAllTasks.filter((task) => boardIdOf(task, stageStore.getAllStages) === currentId)
})

/**
 * Change la portée, sans quitter la liste.
 * @param value Tableau affiché ou tous les tableaux
 */
function setScope(value: 'board' | 'all') {
  scope.value = value
  activeIndex.value = 0
}

/**
 * Filtres enregistrés proposés, tous sur une saisie vide, sinon ceux dont le
 * nom contient la saisie. Celui qui est appliqué reste proposé, coché.
 */
const savedItems = computed<SavedItem[]>(() => {
  if (tagMode.value) return []

  return savedFilterStore.getAllSavedFilters
    .filter((filter) => normalizeSearchText(filter.name).includes(needle.value))
    .map((filter) => {
      const empty = !hasCriteria(filter.criteria)
      const applied = !empty && sameCriteria(filter.criteria, boardFilter.criteria)
      return { kind: 'saved', id: filter.id, label: filter.name, filter, empty, applied }
    })
})

// Filtre actif différent de tous les filtres enregistrés
const canSave = computed(
  () =>
    boardFilter.isActive &&
    !savedFilterStore.getAllSavedFilters.some((filter) => sameCriteria(filter.criteria, boardFilter.criteria)),
)

/**
 * Tags proposés : portés par au moins une tâche active, pas encore
 * sélectionnés, dont le nom contient la saisie. Triés par nom.
 */
const tagItems = computed<SearchItem[]>(() => {
  const ids = new Set<number>()
  for (const task of taskStore.getAllTasks) {
    for (const tag of task.tags ?? []) ids.add(tag.id)
  }

  return [...ids]
    .filter((id) => !boardFilter.tagIds.includes(id))
    .map((id) => tagStore.getTagById(id))
    .filter((tag): tag is Tag => tag !== undefined)
    .filter((tag) => normalizeSearchText(tag.name).includes(needle.value))
    .sort(compareTagNames)
    .map((tag) => ({ kind: 'tag', id: tag.id, label: tag.name }))
})

/**
 * Nom d'un filtre rapide dans la langue active.
 * @param status Filtre rapide
 */
function statusLabel(status: TaskStatus): string {
  return t(`board.status.${status}`)
}

/**
 * Filtres rapides proposés, pas encore sélectionnés, dont le nom contient la
 * saisie (tous sur une saisie vide), et qui gardent au moins une tâche. Le
 * nombre de tâches concernées est affiché à droite.
 */
const statusItems = computed<SearchItem[]>(() => {
  if (tagMode.value) return []

  const now = new Date()
  return TASK_STATUSES.filter((status) => !boardFilter.statuses.includes(status)).flatMap((status) => {
    const label = statusLabel(status)
    if (!normalizeSearchText(label).includes(needle.value)) return []
    const count = scopedTasks.value.filter((task) => taskHasStatus(task, status, now)).length
    return count ? [{ kind: 'status' as const, status, label, count }] : []
  })
})

/**
 * Nom d'une priorité filtrée dans la langue active (« Priorité haute »).
 * @param priority Priorité
 */
function priorityLabel(priority: PriorityLevel): string {
  return t(`task.priority.level.${priority}`)
}

/**
 * Priorités proposées avec les filtres rapides, selon les mêmes règles.
 */
const priorityItems = computed<SearchItem[]>(() => {
  if (tagMode.value) return []

  return PRIORITY_LEVELS.filter((priority) => !boardFilter.priorities.includes(priority)).flatMap((priority) => {
    const label = priorityLabel(priority)
    if (!normalizeSearchText(label).includes(needle.value)) return []
    const count = scopedTasks.value.filter((task) => task.priority === priority).length
    return count ? [{ kind: 'priority' as const, priority, label, count }] : []
  })
})

/**
 * Tâches proposées : celles qui passent le filtre (tags et filtres rapides
 * compris) et contiennent les mots saisis, avec un extrait si la
 * correspondance est dans la description ou dans un point de la checklist.
 */
const taskItems = computed<SearchItem[]>(() => {
  if (tagMode.value || !terms.value.length) return []

  // Au Planning avec plusieurs tableaux, aucun n'est affiché seul : chaque tâche dit le sien
  const currentId = inPlanning.value && boardStore.getAllBoards.length > 1 ? null : boardStore.current?.id
  return scopedTasks.value
    .filter((task) =>
      taskMatchesFilter(task, terms.value, boardFilter.tagIds, boardFilter.statuses, boardFilter.priorities),
    )
    .slice(0, MAX_TASK_SUGGESTIONS)
    .map((task) => {
      const inTitle = terms.value.every((term) => normalizeSearchText(task.title).includes(term))
      const boardId = boardIdOf(task, stageStore.getAllStages)
      return {
        kind: 'task',
        id: task.id,
        label: task.title,
        excerpt: inTitle ? '' : taskMatchExcerpt(task, terms.value),
        stage: stageStore.getAllStages.find((stage) => stage.id === task.stageId)?.name ?? '',
        // Tableau affiché seulement pour une tâche d'un autre tableau
        board: boardId === currentId ? null : (boardStore.getAllBoards.find((board) => board.id === boardId) ?? null),
      }
    })
})

// Groupes affichés, sections vides masquées
const groups = computed(() => {
  const result: { kind: string; label: string; items: SearchItem[] }[] = []
  if (!tagMode.value && terms.value.length) {
    result.push({ kind: 'text', label: '', items: [{ kind: 'text', label: text.value.trim() }] })
  }
  if (savedItems.value.length) {
    result.push({ kind: 'saved', label: t('board.savedFilters.title'), items: savedItems.value })
  }
  const quickFilters = [...statusItems.value, ...priorityItems.value]
  if (quickFilters.length) {
    result.push({ kind: 'status', label: t('board.quickFilters'), items: quickFilters })
  }
  if (tagItems.value.length && (tagMode.value || needle.value)) {
    result.push({ kind: 'tag', label: t('board.searchTags'), items: tagItems.value })
  }
  if (taskItems.value.length) {
    result.push({
      kind: 'task',
      label: `${t('board.searchTasks')} · ${taskItems.value.length}`,
      items: taskItems.value,
    })
  }
  return result
})

const items = computed(() => groups.value.flatMap((group) => group.items))
const activeItem = computed(() => items.value[activeIndex.value])
// Avec plusieurs tableaux, la liste s'ouvre même sans option, pour garder les puces de portée
const listOpen = computed(
  () => focused.value && !listDismissed.value && !nameForm.value && (items.value.length > 0 || multiBoard.value),
)

/**
 * Id DOM d'une option, pour `aria-activedescendant`.
 * @param item Option
 */
function optionId(item: SearchItem): string {
  if (item.kind === 'text') return 'search-option-text'
  if (item.kind === 'status') return `search-option-status-${item.status}`
  if (item.kind === 'priority') return `search-option-priority-${item.priority}`
  return `search-option-${item.kind}-${item.id}`
}

// Filtre texte du board, appliqué après un court délai (pas en mode `#`)
let debounce: ReturnType<typeof setTimeout> | undefined
watch(text, (value) => {
  listDismissed.value = false
  activeIndex.value = 0
  clearTimeout(debounce)
  debounce = setTimeout(applyQuery, SEARCH_DEBOUNCE_MS, value)
})

/**
 * Reporte la saisie dans le filtre du board (vide en mode `#`).
 * @param value Texte saisi
 */
function applyQuery(value: string) {
  boardFilter.query = value.trimStart().startsWith('#') ? '' : value
}

// Filtre vidé ailleurs (ex : rechargement) : le champ suit
watch(
  () => boardFilter.query,
  (query) => {
    if (!tagMode.value && query !== text.value) text.value = query
  },
)

/**
 * Prévient l'utilisateur si le filtre de tags mémorisé n'a pas pu être enregistré.
 * @param save Enregistrement en cours
 */
function saveFilter(save: Promise<void>) {
  save.catch(() => showError(t('board.filterNotSaved')))
}

/**
 * Applique l'option choisie.
 * @param item Option de la liste
 */
function choose(item: SearchItem) {
  if (item.kind === 'saved') {
    applySaved(item)
    return
  }
  if (item.kind === 'tag') {
    saveFilter(boardFilter.addTag(item.id))
    setText('')
  } else if (item.kind === 'status') {
    boardFilter.addStatus(item.status)
    setText('')
  } else if (item.kind === 'priority') {
    boardFilter.addPriority(item.priority)
    setText('')
  } else if (item.kind === 'task') {
    // Tâche d'un autre tableau, ce tableau est d'abord affiché
    void boardStore.showTask(item.id)
    input.value?.blur()
  }
  listDismissed.value = true
}

/**
 * Remplace le filtre courant par un filtre enregistré. Sans critère, il
 * montrerait toutes les tâches : il n'est pas appliqué.
 * @param item Filtre choisi
 */
function applySaved({ filter, empty }: SavedItem) {
  if (empty) return
  // Saisie remplacée avec le filtre, une recherche en attente ne doit pas l'écraser
  clearTimeout(debounce)
  text.value = filter.criteria.query
  saveFilter(boardFilter.apply(filter.criteria))
  // Après l'observateur de la saisie, qui rouvre la liste
  void nextTick(() => {
    listDismissed.value = true
  })
}

/**
 * Ouvre ou ferme la saisie du nom du filtre courant, le texte saisi étant
 * d'abord appliqué.
 */
function toggleSaveForm() {
  if (nameForm.value) {
    closeNameForm(false)
    return
  }
  clearTimeout(debounce)
  applyQuery(text.value)
  nameForm.value = { filter: null }
}

/**
 * Ouvre la saisie du nouveau nom d'un filtre enregistré. Le focus quitte
 * d'abord son bouton, retiré avec la liste, ce qui refermerait tout.
 * @param filter Filtre enregistré
 */
function startRename(filter: SavedFilter) {
  input.value?.focus()
  nameForm.value = { filter }
}

/**
 * Referme la saisie d'un nom et rend le focus au champ. La liste revient
 * après un renommage, pas après l'enregistrement du filtre courant.
 * @param saved Vrai si le nom a été enregistré
 */
function closeNameForm(saved: boolean) {
  const renaming = !!nameForm.value?.filter
  nameForm.value = null
  // Focus parti ailleurs pendant l'enregistrement, il y reste
  if (saved && !focused.value) return
  input.value?.focus()
  listDismissed.value = !renaming
}

/**
 * Garde le focus dans la saisie du nom au clic à côté de son champ.
 * @param event Appui de la souris dans le panneau
 */
function keepFocus(event: MouseEvent) {
  if (!(event.target instanceof HTMLInputElement)) event.preventDefault()
}

/**
 * Remplace les critères d'un filtre enregistré par ceux du filtre courant,
 * annulable tant que l'ancien filtre avait des critères.
 * @param filter Filtre enregistré
 */
async function updateSaved(filter: SavedFilter) {
  // L'action disparaît une fois le filtre à jour, le focus revient au champ
  input.value?.focus()
  clearTimeout(debounce)
  applyQuery(text.value)

  try {
    await savedFilterStore.updateSavedFilter(filter.id, { criteria: boardFilter.criteria })
  } catch {
    showError(t('board.savedFilters.saveFailed'))
    return
  }

  if (hasCriteria(filter.criteria)) {
    showUndo(t('board.savedFilters.updated'), { detail: filter.name, undo: () => restoreCriteria(filter) })
  } else {
    showSuccess(t('board.savedFilters.updated'), filter.name)
  }
}

/**
 * Annule le remplacement des critères d'un filtre.
 * @param filter Filtre avant son remplacement
 */
async function restoreCriteria(filter: SavedFilter) {
  try {
    await savedFilterStore.updateSavedFilter(filter.id, { criteria: filter.criteria })
  } catch {
    showError(t('board.savedFilters.saveFailed'), t('board.savedFilters.restoreFailed'))
  }
}

/**
 * Supprime un filtre enregistré, annulable. Le filtre du tableau ne change pas.
 * @param filter Filtre enregistré
 */
async function deleteSaved(filter: SavedFilter) {
  // La ligne disparaît avec son bouton, le focus revient au champ
  input.value?.focus()
  activeIndex.value = 0

  try {
    await savedFilterStore.deleteSavedFilter(filter.id)
  } catch {
    showError(t('board.savedFilters.deleteFailed'))
    return
  }

  // Un filtre vide ne se recrée pas, il n'y a rien à rétablir
  if (hasCriteria(filter.criteria)) {
    showUndo(t('board.savedFilters.deleted'), { detail: filter.name, undo: () => restoreSaved(filter) })
  } else {
    showSuccess(t('board.savedFilters.deleted'), filter.name)
  }
}

/**
 * Annule la suppression d'un filtre, recréé à sa place.
 * @param filter Filtre supprimé
 */
async function restoreSaved(filter: SavedFilter) {
  try {
    await savedFilterStore.createSavedFilter(filter.name, filter.criteria, filter.position)
  } catch {
    showError(t('board.savedFilters.saveFailed'), t('board.savedFilters.restoreFailed'))
  }
}

/**
 * Remplace la saisie et l'applique aussitôt au filtre.
 * @param value Nouveau texte
 */
function setText(value: string) {
  text.value = value
  clearTimeout(debounce)
  applyQuery(value)
}

/**
 * Retire un tag du filtre.
 * @param tagId Id du tag
 */
function removeTag(tagId: number) {
  saveFilter(boardFilter.removeTag(tagId))
}

/**
 * Vide texte et tags.
 */
function clearAll() {
  setText('')
  saveFilter(boardFilter.clear())
}

/**
 * Retour arrière sur une saisie vide, retire la dernière chip affichée, un
 * tag, sinon une priorité, sinon un filtre rapide.
 */
function removeLastChip() {
  const lastTag = boardFilter.tagIds.at(-1)
  const lastPriority = boardFilter.priorities.at(-1)
  const lastStatus = boardFilter.statuses.at(-1)
  if (lastTag !== undefined) removeTag(lastTag)
  else if (lastPriority) boardFilter.removePriority(lastPriority)
  else if (lastStatus) boardFilter.removeStatus(lastStatus)
}

/**
 * Navigation clavier dans le champ et la liste.
 * @param event Touche pressée
 */
function onKeydown(event: KeyboardEvent) {
  switch (event.key) {
    case 'ArrowDown':
    case 'ArrowUp': {
      event.preventDefault()
      if (!items.value.length) return
      listDismissed.value = false
      const step = event.key === 'ArrowDown' ? 1 : -1
      activeIndex.value = (activeIndex.value + step + items.value.length) % items.value.length
      break
    }
    case 'Enter':
      event.preventDefault()
      if (listOpen.value && activeItem.value) choose(activeItem.value)
      break
    case 'Escape':
      event.preventDefault()
      if (listOpen.value) listDismissed.value = true
      else {
        clearAll()
        input.value?.blur()
      }
      break
    case 'Backspace':
      if (!text.value) removeLastChip()
      break
  }
}

/**
 * Entrée du focus dans la barre ou sa liste. Venue de l'extérieur, c'est une
 * nouvelle ouverture, la portée revient au tableau affiché.
 */
function onFocusIn() {
  if (focused.value) return
  focused.value = true
  listDismissed.value = false
  scope.value = 'board'
}

/**
 * Sortie du focus. Un passage du champ aux puces de portée (Tab) garde la liste ouverte.
 * @param event Perte du focus, avec l'élément qui le reçoit
 */
function onFocusOut(event: FocusEvent) {
  if (event.relatedTarget instanceof Node && root.value?.contains(event.relatedTarget)) return
  focused.value = false
  nameForm.value = null
}

/**
 * Échap sur une puce de portée ou une action d'un filtre enregistré, rend le focus au champ en fermant la liste.
 */
function backToInput() {
  input.value?.focus()
  listDismissed.value = true
}

// Ctrl+F / Cmd+F : focus dans la barre depuis n'importe où sur le board
useSearchShortcut(input)

// Sans eux la recherche marche quand même, l'échec est logué par le store
onMounted(() => void savedFilterStore.loadAllSavedFilters().catch(() => undefined))

onBeforeUnmount(() => clearTimeout(debounce))

defineExpose({ focus: () => input.value?.focus() })
</script>

<style scoped>
.board-search {
  position: relative;
  flex: 1;
  max-width: 30rem;
  min-width: 12rem;
}

.search-box {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.375rem;
  min-height: 2.25rem;
  padding: 0.25rem 0.625rem;
  border: 1px solid var(--p-content-border-color);
  border-radius: var(--p-border-radius-md);
  background: var(--p-form-field-background);
  cursor: text;
  transition:
    border-color 0.15s,
    box-shadow 0.15s;
}

.search-box.is-focused {
  border-color: var(--p-primary-color);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--p-primary-color) 25%, transparent);
}

.search-icon,
.search-hint,
.option-icon {
  color: var(--p-text-muted-color);
  font-size: 0.875rem;
}

.search-input {
  flex: 1;
  min-width: 6rem;
  background: transparent;
  border: none;
  outline: none;
  color: var(--p-text-color);
}

.search-input::placeholder {
  color: var(--p-text-muted-color);
}

.search-shortcut {
  font-size: 0.75rem;
  color: var(--p-text-muted-color);
  border: 1px solid var(--p-content-border-color);
  border-radius: 4px;
  padding: 0 0.3rem;
}

.search-clear {
  display: flex;
  color: var(--p-text-muted-color);
  cursor: pointer;
}

.search-clear:hover {
  color: var(--p-text-color);
}

.search-panel {
  position: absolute;
  z-index: 50;
  top: calc(100% + 0.375rem);
  left: 0;
  right: 0;
  display: flex;
  flex-direction: column;
  max-height: 24rem;
  padding: 0.25rem;
  border: 1px solid var(--p-content-border-color);
  border-radius: var(--p-border-radius-md);
  background: var(--p-overlay-popover-background, var(--p-content-background));
  box-shadow: 0 8px 24px rgb(0 0 0 / 0.25);
}

.search-list {
  min-height: 0;
  overflow-y: auto;
}

/* Portée de la recherche, deux puces comme la maquette */
.search-scope {
  display: flex;
  gap: 0.25rem;
  padding: 0.25rem 0.25rem 0.375rem;
}

.scope-chip {
  max-width: 50%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 0.125rem 0.5625rem;
  border: 1px solid var(--p-form-field-border-color);
  border-radius: 999px;
  font-size: 0.75rem;
  color: var(--p-text-muted-color);
  cursor: pointer;
}

.scope-chip:hover {
  color: var(--p-text-color);
}

.scope-chip.is-on {
  border-color: var(--p-primary-color);
  background: var(--p-highlight-background);
  color: var(--p-primary-color);
}

.scope-chip:focus-visible {
  outline: 2px solid var(--p-primary-color);
  outline-offset: 1px;
}

.search-group {
  padding: 0.375rem 0.5rem 0.125rem;
  font-size: 0.75rem;
  color: var(--p-text-muted-color);
}

.search-separator {
  margin: 0.25rem 0;
  border-top: 1px solid var(--p-content-border-color);
}

.search-option {
  color: var(--p-text-color);
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.375rem 0.5rem;
  border-radius: var(--p-border-radius-sm);
  cursor: pointer;
}

.search-option.is-active {
  background: var(--p-content-hover-background);
}

/* Filtre enregistré, l'option et ses actions côte à côte */
.saved-row {
  display: flex;
  align-items: center;
  border-radius: var(--p-border-radius-sm);
}

.saved-row.is-active {
  background: var(--p-content-hover-background);
}

.saved-option {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
  padding: 0.375rem 0.5rem;
  color: var(--p-text-color);
  cursor: pointer;
}

.saved-option.is-empty {
  color: var(--p-text-muted-color);
  cursor: default;
}

/* Masquées par `visibility`, donc hors de la tabulation, sauf sur l'option active */
.saved-actions {
  display: flex;
  flex: none;
  gap: 0.125rem;
  padding-right: 0.25rem;
  visibility: hidden;
}

.saved-row.is-active .saved-actions,
.saved-row:focus-within .saved-actions {
  visibility: visible;
}

.saved-actions button {
  display: grid;
  place-items: center;
  width: 1.5rem;
  height: 1.5rem;
  border-radius: var(--p-border-radius-sm);
  color: var(--p-text-muted-color);
  cursor: pointer;
}

.saved-actions button:hover {
  color: var(--p-text-color);
}

.saved-actions button:focus-visible {
  outline: 2px solid var(--p-primary-color);
}

.saved-actions .pi {
  font-size: 0.8rem;
}

.option-task {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}

.option-excerpt,
.option-meta {
  font-size: 0.75rem;
  color: var(--p-text-muted-color);
}

.option-meta {
  margin-left: auto;
  max-width: 35%;
  flex-shrink: 0;
}

.option-place {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  max-width: 45%;
}

/* Chip d'un filtre rapide, à l'accent pour la distinguer des tags */
.status-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  max-width: 100%;
  padding: 1px 0.375rem;
  border-radius: var(--p-border-radius-md);
  font-size: 0.75rem;
  font-weight: 500;
  line-height: 1.25;
  background: color-mix(in srgb, var(--p-primary-color) 15%, transparent);
  color: var(--p-primary-color);
}

.status-chip .pi {
  /* La ligne de base des icônes est arrondie au pixel inférieur, jusqu'à 1px
     trop haut : le demi-pixel en fait un arrondi au plus proche */
  position: relative;
  top: 0.5px;
  font-size: 0.7rem;
}

.status-chip-remove {
  display: inline-flex;
  cursor: pointer;
  opacity: 0.7;
}

.status-chip-remove:hover {
  opacity: 1;
}

.status-chip-remove .pi {
  font-weight: 700;
}

mark {
  background: color-mix(in srgb, var(--p-primary-color) 30%, transparent);
  color: inherit;
  border-radius: 2px;
}
</style>
