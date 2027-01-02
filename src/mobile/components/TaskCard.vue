<template>
  <!-- Appui long : Android l'envoie comme un clic droit, qui ouvre les actions -->
  <button
    type="button"
    class="task-card"
    data-testid="task-card"
    :data-task-id="task.id"
    @click="openTask(task)"
    @contextmenu.prevent="openTaskActions(task.id)"
  >
    <span class="task-card-head">
      <span class="task-card-title">{{ task.title }}</span>
      <PriorityBadge data-testid="task-priority" :priority="task.priority" tooltipDisabled />
    </span>
    <span class="task-card-meta">
      <TagChip v-for="tag in tags" :key="tag.id" :tagId="tag.id" :name="tag.name" size="small" />
      <time v-if="date" :datetime="date.toISOString()" :class="['task-card-date', dateState]">
        <i class="pi pi-calendar" aria-hidden="true"></i>{{ shortDateLabel(date, now) }}
      </time>
      <DueDateBadge :dueDate="task.dueDate" tooltipDisabled />
      <ChecklistBadge :checklist="task.checklist" tooltipDisabled />
      <i
        v-if="hasDescription(task.description)"
        class="pi pi-align-left"
        role="img"
        :aria-label="t('task.dialog.description')"
      ></i>
      <DocumentsBadge :documents="task.documents" tooltipDisabled />
      <i v-if="task.recurrenceId" class="pi pi-sync" role="img" :aria-label="t('mobile.recurring')"></i>
      <span v-if="place" class="task-card-place">{{ place }}</span>
    </span>
  </button>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { startState } from '@core/shared/dueDate.helper'
import ChecklistBadge from '../../renderer/components/ChecklistBadge.vue'
import DocumentsBadge from '../../renderer/components/DocumentsBadge.vue'
import DueDateBadge from '../../renderer/components/DueDateBadge.vue'
import PriorityBadge from '../../renderer/components/PriorityBadge.vue'
import TagChip from '../../renderer/components/TagChip.vue'
import { useBoardStore } from '../../renderer/stores/Board'
import { useStageStore } from '../../renderer/stores/Stage'
import { useTagStore } from '../../renderer/stores/Tag'
import type { Task } from '../../renderer/types/task.types'
import { shortDateLabel } from '../../renderer/utils/date.helper'
import { hasDescription } from '../../renderer/utils/description.helper'
import { useNow } from '../../renderer/utils/now.helper'
import { compareTagNames } from '../../renderer/utils/tag.helper'
import { openTask, openTaskActions } from '../utils/taskSheets'

/** Carte d'une tâche : toucher l'ouvre, un appui long montre ses actions. */
const props = defineProps<{
  task: Task
  showPlace?: boolean // tableau et colonne, hors du tableau
}>()

const { t } = useI18n()
const tagStore = useTagStore()
const stageStore = useStageStore()
const boardStore = useBoardStore()
const now = useNow()

// Nom lu dans le store : un tag renommé ailleurs se voit aussitôt
const tags = computed(() =>
  (props.task.tags ?? [])
    .filter((tag) => !tagStore.wasDeleted(tag.id))
    .map((tag) => tagStore.getTagById(tag.id) ?? tag)
    .sort(compareTagNames),
)
const date = computed(() => (props.task.startDate ? new Date(props.task.startDate) : null))
const dateState = computed(() => startState(props.task, now.value) ?? '')

const place = computed(() => {
  if (!props.showPlace) return ''
  const stage = stageStore.getAllStages.find((candidate) => candidate.id === props.task.stageId)
  const boards = boardStore.getAllBoards
  const board = boards.length > 1 ? boards.find((candidate) => candidate.id === stage?.boardId) : undefined
  return [board?.name, stage?.name].filter(Boolean).join(' · ')
})
</script>
