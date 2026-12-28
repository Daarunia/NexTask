import { useI18n } from 'vue-i18n'
import { useTaskStore } from '../stores/Task'
import type { Task } from '../types/task.types'
import type { TaskChecklist } from '../types/checklist.types'
import type { BoardLists } from './boardOrder.helper'
import { isChecklistComplete, withItemChecked, withSavedItem } from './checklist.helper'
import { useActionToast, useErrorToast } from './toast.helper'

/**
 * Coche des points de checklist depuis les cartes du tableau.
 * @param board Colonnes locales du tableau
 * @param archiveTask Archive une tâche (proposé quand sa checklist est terminée)
 */
export function useCardChecklist(board: BoardLists, archiveTask: (task: Task) => unknown) {
  const taskStore = useTaskStore()
  const { t } = useI18n()
  const showError = useErrorToast()
  const showAction = useActionToast()

  /**
   * Modifie la checklist d'une carte dans sa colonne locale, retrouvée par id
   * (la carte a pu bouger pendant un appel). Rien ne change si la carte a quitté
   * le tableau ou n'a plus de checklist.
   * @param taskId Id de la tâche
   * @param update Nouvelle checklist, à partir de celle affichée
   */
  function updateLocalChecklist(taskId: number, update: (checklist: TaskChecklist) => TaskChecklist) {
    board.update(taskId, (task) => (task.checklist ? { ...task, checklist: update(task.checklist) } : task))
  }

  /**
   * Checklist terminée depuis la carte, toast qui propose d'archiver la tâche.
   * Le bouton disparaît si la carte a quitté le tableau entre-temps.
   * @param task Tâche de la carte
   */
  function offerArchive(task: Task) {
    showAction(t('checklist.allDone'), task.title, {
      label: t('common.archive'),
      run: () => archiveTask(task),
      available: () => board.find(task.id) !== null,
    })
  }

  /**
   * Coche ou décoche un point de checklist depuis la carte. Le point change tout
   * de suite dans la copie locale, puis prend sa version enregistrée, ou revient
   * à son état d'avant si l'enregistrement échoue. Seul ce point est touché, une
   * autre coche en cours reste affichée. Le dernier point coché propose
   * d'archiver la tâche, dans un toast.
   * @param task Tâche de la carte
   * @param itemId Id du point
   * @param isChecked Nouvel état du point
   */
  async function checkChecklistItem(task: Task, itemId: number, isChecked: boolean) {
    const location = board.find(task.id)
    const previous = location?.list[location.index].checklist
    const wasChecked = previous?.items.find((item) => item.id === itemId)?.isChecked
    if (!previous || wasChecked === undefined) return

    updateLocalChecklist(task.id, (checklist) => withItemChecked(checklist, itemId, isChecked))

    try {
      const updatedTask = await taskStore.setChecklistItemChecked(task.id, itemId, isChecked)
      const saved = updatedTask.checklist?.items.find((item) => item.id === itemId)
      if (saved) updateLocalChecklist(task.id, (checklist) => withSavedItem(checklist, saved))
      // Complétude lue en base, une seule proposition même si deux coches se croisent
      if (isChecked && isChecklistComplete(updatedTask.checklist) && !isChecklistComplete(previous)) offerArchive(task)
    } catch {
      updateLocalChecklist(task.id, (checklist) => withItemChecked(checklist, itemId, wasChecked))
      showError(t('checklist.checkFailed'))
    }
  }

  return { checkChecklistItem }
}
