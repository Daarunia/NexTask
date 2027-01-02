<template>
  <TaskActionsSheet
    :task="actionsTask"
    @close="actionsTaskId = null"
    @open="openTask"
    @duplicate="duplicateTask"
    @toggle-tag="toggleTaskTag"
    @priority="setPriority"
    @start-date="setStartDate"
    @due-date="setDueDate"
    @move="move"
    @move-board="moveTaskToBoard"
    @archive="archiveTask"
  />

  <QuickAddSheet v-if="quickAddDraft" :draft="quickAddDraft" @close="quickAddDraft = null" @details="openForm" />

  <KanbanTaskDialog
    v-if="KanbanTaskDialog"
    v-model="formVisible"
    :stageId="formDraft?.stageId ?? formTask?.stageId ?? 0"
    :editTask="formTask"
    :position="formPosition"
    :creationMode="formDraft !== null"
    :defaultTags="formTags"
    :initialStartDate="formDraft?.startDate ?? null"
    :initialTitle="formDraft?.title"
    @task-saved="onTaskSaved"
    @archive-task="archiveTask"
    @duplicate-task="duplicateTask"
  />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSettingsStore } from '../../renderer/stores/Settings'
import { useTagStore } from '../../renderer/stores/Tag'
import { useTaskStore } from '../../renderer/stores/Task'
import type { TagSelection } from '../../renderer/types/tag.types'
import type { Task } from '../../renderer/types/task.types'
import { useOnDemandComponent } from '../../renderer/utils/onDemand.helper'
import { newTaskPosition, positionsAfterTopInsert } from '../../renderer/utils/planning.helper'
import { sameTagName } from '../../renderer/utils/tag.helper'
import { useErrorToast } from '../../renderer/utils/toast.helper'
import { useStoreTaskActions } from '../utils/storeTaskActions'
import { actionsTaskId, formDraft, formTask, openTask, quickAddDraft, type TaskFormDraft } from '../utils/taskSheets'
import QuickAddSheet from './QuickAddSheet.vue'
import TaskActionsSheet from './TaskActionsSheet.vue'

/**
 * Feuilles et formulaire de tâche, communs à tous les écrans. Les écrans lisent
 * le store des tâches, que les actions tiennent à jour (comme le Planning desktop).
 */
const { t } = useI18n()
const settings = useSettingsStore()
const taskStore = useTaskStore()
const tagStore = useTagStore()
const showError = useErrorToast()

const {
  activeTask,
  updateTagCounts,
  toggleTaskTag,
  setStartDate,
  setDueDate,
  setPriority,
  moveTaskToBoard,
  archiveTask,
  duplicateTask,
} = useStoreTaskActions()

const actionsTask = computed(() => activeTask(actionsTaskId.value))

const formVisible = computed({
  get: () => formTask.value !== null || formDraft.value !== null,
  set: (visible) => {
    if (visible) return
    formTask.value = null
    formDraft.value = null
  },
})

// Formulaire (validation, calendrier) chargé à sa première ouverture
const KanbanTaskDialog = useOnDemandComponent(
  () => formVisible.value,
  () => import('../../renderer/components/kanban/KanbanTaskDialog.vue'),
  () => (formVisible.value = false),
)

/** Tâches actives d'une colonne. */
function stageTasks(stageId: number): Task[] {
  return taskStore.getAllTasks.filter((task) => task.stageId === stageId)
}

const formPosition = computed(() =>
  formDraft.value ? newTaskPosition(stageTasks(formDraft.value.stageId), settings.newTaskPosition) : 0,
)

// Tags de l'ajout rapide : ceux qui existent déjà, les autres gardés par leur nom
const formTags = computed<TagSelection[]>(() =>
  (formDraft.value?.tags ?? []).map((name) => {
    const tag = tagStore.getAllTags.find((candidate) => sameTagName(candidate.name, name))
    return tag ? { id: tag.id, name: tag.name } : { name }
  }),
)

/** Passe de l'ajout rapide au formulaire complet, saisie gardée. */
function openForm(draft: TaskFormDraft) {
  quickAddDraft.value = null
  formTask.value = null
  formDraft.value = draft
}

/**
 * Déplace une tâche dans une colonne.
 * @param taskId Id de la tâche
 * @param stageId Colonne d'arrivée, la sienne comprise
 * @param place Haut ou bas de la colonne
 */
async function move(taskId: number, stageId: number, place: 'top' | 'bottom') {
  try {
    await taskStore.moveTaskToStage(taskId, stageId, place === 'top' ? 0 : undefined)
  } catch {
    showError(t('board.moveCanceled'))
  }
}

/**
 * Tâche enregistrée : compteurs des tags, et positions des autres cartes pour
 * une création en haut de colonne, que le serveur ne décale pas.
 * @param task Tâche enregistrée
 */
async function onTaskSaved(task: Task) {
  const newTagIds = (task.tags ?? []).map((tag) => tag.id)
  if (!formDraft.value) {
    updateTagCounts(
      (formTask.value?.tags ?? []).map((tag) => tag.id),
      newTagIds,
    )
    return
  }

  updateTagCounts([], newTagIds)
  if (settings.newTaskPosition !== 'top') return
  const others = stageTasks(task.stageId).filter((other) => other.id !== task.id)
  try {
    await taskStore.updateTaskBatch(positionsAfterTopInsert(others))
  } catch {
    showError(t('board.orderNotSaved'), t('board.orderNotSavedDetail'))
  }
}
</script>
