<template>
  <BottomSheet :visible="task !== null" :title="shown?.title ?? ''" testId="task-actions" @close="$emit('close')">
    <template v-if="shown">
      <template v-if="stages.length > 1">
        <h3 class="sheet-label">{{ t('board.cardMenu.moveTo') }}</h3>
        <div class="sheet-grid">
          <button
            v-for="stage in stages"
            :key="stage.id"
            type="button"
            :class="['sheet-option', { selected: stage.id === shown.stageId }]"
            :aria-pressed="stage.id === shown.stageId"
            data-testid="action-stage"
            @click="done(() => stage.id !== shown!.stageId && $emit('move', shown!.id, stage.id, 'bottom'))"
          >
            <span class="truncate">{{ stage.name }}</span>
            <i v-if="stage.id === shown.stageId" class="pi pi-check" aria-hidden="true"></i>
          </button>
        </div>
      </template>

      <h3 class="sheet-label">{{ t('task.priority.label') }}</h3>
      <div class="sheet-row" role="group" :aria-label="t('task.priority.label')">
        <button
          v-for="priority in PRIORITIES"
          :key="priority"
          type="button"
          :class="['sheet-option', { selected: currentPriority === priority }]"
          :aria-pressed="currentPriority === priority"
          :data-testid="`action-priority-${priority}`"
          @click="done(() => $emit('priority', shown!, priority))"
        >
          {{ t(`task.priority.${priority}`) }}
        </button>
      </div>

      <button
        v-for="row in rows"
        :key="row.id"
        type="button"
        :class="['sheet-action', { danger: row.danger }]"
        :data-testid="`action-${row.id}`"
        :aria-expanded="row.options ? expanded === row.id : undefined"
        @click="row.options ? toggle(row.id) : done(row.run!)"
      >
        <i :class="['pi', row.icon]" aria-hidden="true"></i>
        <span class="flex-1">{{ row.label }}</span>
        <i v-if="row.options" :class="['pi', expanded === row.id ? 'pi-chevron-up' : 'pi-chevron-down']"></i>
      </button>

      <!-- Choix de l'action dépliée (tags, dates, autre tableau) -->
      <div v-if="options.length" class="chip-row" data-testid="action-options">
        <button
          v-for="option in options"
          :key="option.label"
          type="button"
          :class="['chip', { selected: option.selected }]"
          :aria-pressed="option.selected"
          @click="option.keepOpen ? option.run() : done(option.run)"
        >
          <span v-if="option.swatch" class="chip-dot" :style="{ backgroundColor: option.swatch }"></span>
          {{ option.label }}
        </button>
      </div>
    </template>
  </BottomSheet>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { DEFAULT_TASK_PRIORITY, PRIORITY_LEVELS, type TaskPriority } from '@core/shared/task.constants'
import { getTagColorStyle } from '../../renderer/constants/tag.constants'
import { useBoardStore } from '../../renderer/stores/Board'
import { useStageStore } from '../../renderer/stores/Stage'
import { useTagStore } from '../../renderer/stores/Tag'
import type { Task } from '../../renderer/types/task.types'
import { type QuickDay, quickStartDate } from '../../renderer/utils/date.helper'
import { quickDueDate } from '../../renderer/utils/dueDate.helper'
import { compareTagNames } from '../../renderer/utils/tag.helper'
import BottomSheet from './BottomSheet.vue'

/** Actions d'une tâche, ouvertes par un appui long : celles du menu contextuel desktop. */
const props = defineProps<{ task: Task | null }>()

const emit = defineEmits<{
  close: []
  open: [task: Task]
  duplicate: [task: Task]
  'toggle-tag': [task: Task, tagId: number]
  priority: [task: Task, priority: TaskPriority]
  'start-date': [task: Task, startDate: Date | null]
  'due-date': [task: Task, dueDate: string | null]
  move: [taskId: number, stageId: number, place: 'top' | 'bottom']
  'move-board': [taskId: number, boardId: number]
  archive: [task: Task]
}>()

const QUICK_DAYS: QuickDay[] = ['today', 'tomorrow', 'nextMonday']
const PRIORITIES: TaskPriority[] = ['none', ...[...PRIORITY_LEVELS].reverse()]

const { t } = useI18n()
const boardStore = useBoardStore()
const stageStore = useStageStore()
const tagStore = useTagStore()

const expanded = ref<string | null>(null)
// Dernière tâche montrée, gardée le temps que la feuille se referme
const shown = ref<Task | null>(null)
watch(
  () => props.task,
  (task, previous) => {
    if (task) shown.value = task
    if (task?.id !== previous?.id) expanded.value = null
  },
  { immediate: true },
)

const boardId = computed(() => stageStore.getAllStages.find((stage) => stage.id === shown.value?.stageId)?.boardId)
const stages = computed(() => (boardId.value === undefined ? [] : stageStore.getStagesOfBoard(boardId.value)))
const currentPriority = computed(() => shown.value?.priority ?? DEFAULT_TASK_PRIORITY)

/** Ferme la feuille après une action. */
function done(action: () => unknown) {
  action()
  emit('close')
}

function toggle(id: string) {
  expanded.value = expanded.value === id ? null : id
}

interface Row {
  id: string
  icon: string
  label: string
  options?: boolean
  danger?: boolean
  run?: () => void
}

const rows = computed<Row[]>(() => {
  const task = shown.value
  if (!task) return []
  return [
    { id: 'open', icon: 'pi-pencil', label: t('board.cardMenu.open'), run: () => emit('open', task) },
    ...(tagStore.getAllTags.length
      ? [{ id: 'tags', icon: 'pi-tag', label: t('board.cardMenu.tags'), options: true }]
      : []),
    { id: 'start', icon: 'pi-calendar', label: t('board.cardMenu.startDate'), options: true },
    { id: 'due', icon: 'pi-hourglass', label: t('task.dueDate.label'), options: true },
    {
      id: 'top',
      icon: 'pi-arrow-up',
      label: t('board.cardMenu.moveTop'),
      run: () => emit('move', task.id, task.stageId, 'top'),
    },
    ...(boardStore.getAllBoards.length > 1
      ? [{ id: 'board', icon: 'pi-clone', label: t('boards.send.menu'), options: true }]
      : []),
    { id: 'duplicate', icon: 'pi-copy', label: t('board.cardMenu.duplicate'), run: () => emit('duplicate', task) },
    { id: 'archive', icon: 'pi-box', label: t('common.archive'), danger: true, run: () => emit('archive', task) },
  ]
})

interface Option {
  label: string
  selected?: boolean
  swatch?: string
  keepOpen?: boolean
  run: () => void
}

const options = computed<Option[]>(() => {
  const task = shown.value
  if (!task) return []
  const startDate = task.startDate ? new Date(task.startDate) : null

  switch (expanded.value) {
    case 'tags':
      return [...tagStore.getAllTags].sort(compareTagNames).map((tag) => ({
        label: tag.name,
        selected: task.tags?.some((carried) => carried.id === tag.id) ?? false,
        swatch: getTagColorStyle(tag.color).swatch,
        keepOpen: true, // plusieurs tags d'affilée
        run: () => emit('toggle-tag', task, tag.id),
      }))
    case 'start':
      return [
        ...QUICK_DAYS.map((day) => ({
          label: t(`board.cardMenu.${day}`),
          run: () => emit('start-date', task, quickStartDate(day, startDate, new Date())),
        })),
        ...(startDate ? [{ label: t('board.cardMenu.clearDate'), run: () => emit('start-date', task, null) }] : []),
      ]
    case 'due':
      return [
        ...QUICK_DAYS.map((day) => ({
          label: t(`board.cardMenu.${day}`),
          run: () => emit('due-date', task, quickDueDate(day, new Date())),
        })),
        ...(task.dueDate ? [{ label: t('board.cardMenu.clearDueDate'), run: () => emit('due-date', task, null) }] : []),
      ]
    case 'board':
      // Un tableau sans colonne ne peut pas recevoir la tâche
      return boardStore.getAllBoards
        .filter((board) => board.id !== boardId.value && stageStore.getStagesOfBoard(board.id).length)
        .map((board) => ({
          label: board.name,
          swatch: board.color ? getTagColorStyle(board.color).swatch : undefined,
          run: () => emit('move-board', task.id, board.id),
        }))
    default:
      return []
  }
})
</script>
