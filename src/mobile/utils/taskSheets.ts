import { ref } from 'vue'
import type { Task } from '../../renderer/types/task.types'

/**
 * Feuilles et dialogue de tâche, montés une fois dans la coquille et ouverts de
 * n'importe quelle page (tableau, planning, recherche).
 */

/** Départ d'une nouvelle tâche. */
export interface NewTaskDraft {
  stageId?: number // colonne proposée, la première du tableau sinon
  startDate?: Date | null
}

/** Nouvelle tâche passée au formulaire complet. */
export interface TaskFormDraft {
  title: string
  stageId: number
  startDate: Date | null
  tags: string[]
}

export const actionsTaskId = ref<number | null>(null)
export const quickAddDraft = ref<NewTaskDraft | null>(null)
export const formTask = ref<Task | null>(null)
export const formDraft = ref<TaskFormDraft | null>(null)

/** Ouvre une tâche dans le formulaire plein écran. */
export function openTask(task: Task): void {
  formDraft.value = null
  formTask.value = task
}

/** Ouvre les actions d'une tâche (appui long). */
export function openTaskActions(taskId: number): void {
  actionsTaskId.value = taskId
}

/** Ouvre l'ajout d'une tâche. */
export function openQuickAdd(draft: NewTaskDraft = {}): void {
  quickAddDraft.value = draft
}
