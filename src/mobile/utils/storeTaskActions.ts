import { useTaskStore } from '../../renderer/stores/Task'
import type { Task } from '../../renderer/types/task.types'
import { useTaskActions } from '../../renderer/utils/taskActions.helper'
import { openTask } from './taskSheets'

/**
 * Actions de tâche branchées sur le store, que les écrans lisent directement :
 * il est déjà à jour après chaque action, comme pour le Planning desktop. À
 * appeler dans le setup d'un composant.
 */
export function useStoreTaskActions() {
  const taskStore = useTaskStore()

  /** Tâche active par son id, null si elle a quitté le tableau. */
  function activeTask(taskId: number | null): Task | null {
    return taskStore.getAllTasks.find((task) => task.id === taskId) ?? null
  }

  const actions = useTaskActions({
    find: (taskId) => {
      const task = activeTask(taskId)
      return task && { task, stageId: task.stageId }
    },
    insert: () => {},
    remove: () => null,
    update: () => {},
    open: (taskId) => {
      const task = activeTask(taskId)
      if (task) openTask(task)
    },
  })

  return { ...actions, activeTask }
}
