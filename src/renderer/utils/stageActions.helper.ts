import type { Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTaskStore } from '../stores/Task'
import { useStageStore } from '../stores/Stage'
import type { Task } from '../types/task.types'
import type { Stage } from '../types/stage.types'
import type { TagColor } from '@core/shared/tag.constants'
import type { BoardLists } from './boardOrder.helper'
import { getLogger } from './logger'
import { useErrorToast, useUndoToast } from './toast.helper'

/** Place enregistrée d'une carte archivée, reprise si l'archivage est annulé. */
export interface ArchivedPlace {
  id: number
  place: { stageId: number; position: number }
}

/**
 * Places enregistrées des cartes d'une colonne, par position : l'annulation
 * de leur archivage remet chaque carte à sa place, dans l'ordre de la colonne.
 * @param stageId Id de la colonne
 * @param tasks Cartes de la colonne
 */
export function archivedPlaces(stageId: number, tasks: readonly Pick<Task, 'id' | 'position'>[]): ArchivedPlace[] {
  return tasks
    .map((task) => ({ id: task.id, place: { stageId, position: task.position } }))
    .sort((a, b) => a.place.position - b.place.position)
}

/** Ce dont les actions sur les colonnes ont besoin du tableau. */
export interface StageActionsSource {
  stages: Ref<Stage[]> // colonnes affichées
  board: Pick<BoardLists, 'lists'>
  isCollapsed: (stageId: number) => boolean
  setStageCollapsed: (stageId: number, collapsed: boolean) => unknown
  // Remet une tâche archivée à sa place (cf. useTaskActions)
  undoArchive: (taskId: number, place: ArchivedPlace['place']) => Promise<unknown>
}

/**
 * Actions sur les colonnes du tableau : renommage, couleur, archivage de leurs
 * tâches et suppression. Chaque changement est affiché tout de suite, puis
 * rétabli si l'enregistrement échoue.
 * @param source Colonnes affichées et colonnes locales des cartes
 */
export function useStageActions(source: StageActionsSource) {
  const { board, stages } = source
  const taskLists = board.lists
  const logger = getLogger()
  const taskStore = useTaskStore()
  const stageStore = useStageStore()
  const { t } = useI18n()
  const showError = useErrorToast()
  const showUndo = useUndoToast()

  /**
   * Renomme une colonne, rétablie si l'enregistrement échoue.
   * @param stage Colonne
   * @param name Nouveau nom, déjà nettoyé
   */
  async function renameStage(stage: Stage, name: string) {
    const previousName = stage.name
    stage.name = name

    try {
      await stageStore.updateStage(stage.id, stage.name)
    } catch {
      stage.name = previousName
      showError(t('board.renameCanceled'))
    }
  }

  /**
   * Change la couleur d'une colonne, affichée tout de suite et rétablie si
   * l'enregistrement échoue.
   * @param stage Colonne
   * @param color Couleur de la palette, `null` pour la retirer
   */
  async function setStageColor(stage: Stage, color: TagColor | null) {
    const previous = stage.color ?? null
    if (previous === color) return
    stage.color = color

    try {
      await stageStore.updateStageColor(stage.id, color)
    } catch {
      stage.color = previous
      showError(t('board.colorNotSaved'))
    }
  }

  /**
   * Archive toutes les tâches d'une colonne en une requête, annulable depuis le
   * toast. L'annulation remet chaque carte à sa place, dans l'ordre de la colonne.
   * @param stage Colonne vidée
   */
  async function archiveStageTasks(stage: Stage) {
    const tasks = taskLists.get(stage.id) ?? []
    if (!tasks.length) return

    const places = archivedPlaces(stage.id, tasks)

    try {
      await taskStore.archiveTasks(tasks.map((task) => task.id))
    } catch {
      showError(t('board.archiveFailed'), t('board.archiveStageTasksFailedDetail'))
      return
    }

    const archivedIds = new Set(places.map(({ id }) => id))
    taskLists.set(
      stage.id,
      (taskLists.get(stage.id) ?? []).filter((task) => !archivedIds.has(task.id)),
    )
    logger.debug('Tâches de la colonne archivées', { stageId: stage.id, count: places.length })

    showUndo(t('board.stageTasksArchived', { count: places.length }, places.length), {
      detail: stage.name,
      undo: async () => {
        for (const { id, place } of places) await source.undoArchive(id, place)
      },
    })
  }

  /**
   * Supprime une colonne, ses tâches étant archivées par le serveur
   * @param stage Colonne à supprimer
   */
  async function deleteStage(stage: Stage) {
    const stageId = stage.id

    try {
      await stageStore.deleteStage(stageId)

      stages.value = stages.value.filter((s) => s.id !== stageId)
      if (source.isCollapsed(stageId)) void source.setStageCollapsed(stageId, false)

      taskLists.delete(stageId)

      logger.debug('Colonne supprimée : ', stageId)
    } catch (error) {
      logger.error('Erreur lors de la suppression de la colonne', {
        stageId,
        error,
      })
      showError(t('board.stageDeleteFailed'), t('board.stageDeleteFailedDetail'))
    }
  }

  return { renameStage, setStageColor, archiveStageTasks, deleteStage }
}
