import { onBeforeUnmount, onMounted, watch } from 'vue'
import { useTaskStore } from '../stores/Task'
import type { Task } from '../types/task.types'
import type { BoardLists } from './boardOrder.helper'

/**
 * Vrai si la tâche est active dans le cache, sur un autre tableau que celui affiché.
 * @param tasks Tâches actives du cache
 * @param taskId Id de la tâche
 * @param boardId Tableau affiché
 */
export function isOnOtherBoard(
  tasks: readonly Pick<Task, 'id' | 'boardId'>[],
  taskId: number,
  boardId: number,
): boolean {
  const taskBoardId = tasks.find((task) => task.id === taskId)?.boardId
  return taskBoardId !== null && taskBoardId !== undefined && taskBoardId !== boardId
}

/** Ce dont la synchronisation du tableau a besoin. */
export interface BoardSyncSource {
  board: BoardLists
  boardId: () => number // tableau affiché
  reload: () => void // colonnes et cartes reconstruites depuis les caches
  openTask: (taskId: number) => void // ouvre une carte du tableau en édition
}

/**
 * Changements venus d'ailleurs que le tableau, repris sans le recharger :
 * documents envoyés depuis le dialogue, écritures d'un assistant IA ou d'un autre client, tâches de
 * l'ajout rapide et des récurrences, tâche à ouvrir (notification, recherche).
 * Abonnements retirés avec le composant.
 * @param source Colonnes locales et actions du tableau
 */
export function useBoardSync(source: BoardSyncSource) {
  const { board } = source
  const taskStore = useTaskStore()

  // Documents ajoutés ou supprimés depuis le dialogue, repris sur la carte. Suivis
  // au niveau du store : un envoi peut se terminer après la fermeture du dialogue.
  taskStore.$onAction(({ name, after }) => {
    if (name !== 'uploadDocument' && name !== 'deleteDocument') return
    after((updated: Task) => {
      board.update(updated.id, (current) => ({
        ...current,
        documents: updated.documents,
        updatedAt: updated.updatedAt,
      }))
    })
  })

  // Écritures venues d'ailleurs, caches déjà relus (cf. externalChanges.helper) : colonnes et cartes
  // reconstruites sur place, sans remonter le tableau ni fermer un dialogue ouvert
  watch(() => taskStore.externalRevision, source.reload)

  // Tâches créées depuis la fenêtre d'ajout rapide, insérées sans recharger le tableau
  const stopQuickAddListener = globalThis.quickAdd.onTaskCreated(board.insert)
  onBeforeUnmount(stopQuickAddListener)

  // Occurrences des tâches récurrentes créées par le main, insérées de même
  const stopRecurrenceListener = globalThis.recurrence.onTasksCreated((tasks) => tasks.forEach(board.insert))
  onBeforeUnmount(stopRecurrenceListener)

  /**
   * Ouvre en édition la tâche demandée par un clic sur sa notification ou sur un
   * résultat de la recherche. Ignorée si elle a quitté le tableau entre-temps, ou
   * si le dialogue est déjà ouvert (la saisie en cours n'est pas remplacée).
   *
   * Une tâche d'un autre tableau est laissée sans consommer la demande. C'est le
   * cas quand `showTask` change de tableau, ce Kanban voit la demande avant
   * d'être démonté et celui du tableau de la tâche la traite à son montage.
   */
  function openRequestedTask() {
    const taskId = taskStore.taskToOpen
    if (taskId === null) return
    if (board.find(taskId) === null && isOnOtherBoard(taskStore.getAllTasks, taskId, source.boardId())) return
    taskStore.taskToOpen = null

    source.openTask(taskId)
  }

  // Demande reçue tableau affiché, ou avant (autre page) : traitée au montage
  watch(() => taskStore.taskToOpen, openRequestedTask)
  onMounted(openRequestedTask)
}
