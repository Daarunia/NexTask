import { nextTick, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTaskStore } from '../stores/Task'
import { useStageStore } from '../stores/Stage'
import type { Task } from '../types/task.types'
import type { Stage } from '../types/stage.types'
import type { useBoardLists } from './boardLists.helper'
import { getLogger } from './logger'
import { setDragging } from './dnd.helper'
import { useErrorToast, useUndoToast } from './toast.helper'
import { sortByStartDate } from './date.helper'
import { sortByDueDate } from './dueDate.helper'
import { sortByPriority } from './priority.helper'

/** Colonnes locales du tableau (cf. useBoardLists). */
export type BoardLists = ReturnType<typeof useBoardLists>

/** Place d'arrivée d'une carte déplacée : haut ou bas de la colonne, ou index voulu. */
export type CardPlace = 'top' | 'bottom' | number

/** Sens d'un déplacement de carte au clavier (Alt+flèche). */
export type MoveDirection = 'up' | 'down' | 'left' | 'right'

/** Tris proposés par le menu d'une colonne. */
export type StageSort = 'startDate' | 'dueDate' | 'priority'

/** Tri d'une colonne et clé du titre de son toast. */
const STAGE_SORTS: Record<StageSort, { sort: (tasks: readonly Task[]) => Task[]; message: string }> = {
  startDate: { sort: sortByStartDate, message: 'board.stageSorted' },
  dueDate: { sort: sortByDueDate, message: 'board.stageSortedByDueDate' },
  priority: { sort: sortByPriority, message: 'board.stageSortedByPriority' },
}

/**
 * Index d'arrivée d'une carte déplacée dans une colonne.
 * @param place Haut ou bas de la colonne, ou index voulu
 * @param length Nombre de cartes de la colonne, sans elle
 */
export function placeIndex(place: CardPlace, length: number): number {
  if (place === 'top') return 0
  if (place === 'bottom') return length
  return Math.min(place, length)
}

/**
 * Remet une liste dans un ordre enregistré : les éléments arrivés depuis
 * restent en bas, ceux qui l'ont quittée sont ignorés.
 * @param list Liste actuelle
 * @param order Ids, dans l'ordre voulu
 */
export function reorderByIds<T extends { id: number }>(list: readonly T[], order: readonly number[]): T[] {
  const byId = new Map(list.map((item) => [item.id, item]))
  const kept = order.flatMap((id) => byId.get(id) ?? [])
  return [...kept, ...list.filter((item) => !order.includes(item.id))]
}

/** Place d'une carte dans sa colonne, pour un déplacement au clavier. */
export interface CardSlot {
  stageId: number
  index: number
  count: number // nombre de cartes de la colonne, elle comprise
}

/** Arrivée d'un déplacement au clavier. */
export interface KeyMove {
  stageId: number
  place: CardPlace
}

/**
 * Arrivée d'une carte déplacée par Alt+flèche : un cran plus haut ou plus bas
 * dans sa colonne (pas sous filtre, où l'ordre affiché est incomplet), ou la
 * colonne dépliée voisine, à la même hauteur (en bas sous filtre).
 * @param from Place de la carte
 * @param direction Sens du déplacement
 * @param columns Colonnes dépliées, dans l'ordre affiché
 * @param filterActive Vrai si un filtre est actif
 * @returns Arrivée, `null` si la carte ne peut pas aller plus loin
 */
export function keyMoveTarget(
  from: CardSlot,
  direction: MoveDirection,
  columns: readonly number[],
  filterActive: boolean,
): KeyMove | null {
  if (direction === 'up' || direction === 'down') {
    const index = from.index + (direction === 'up' ? -1 : 1)
    if (filterActive || index < 0 || index >= from.count) return null
    return { stageId: from.stageId, place: index }
  }

  const stageId = columns[columns.indexOf(from.stageId) + (direction === 'left' ? -1 : 1)]
  if (stageId === undefined) return null
  return { stageId, place: filterActive ? 'bottom' : from.index }
}

/**
 * Colonnes dont la place affichée diffère de la dernière position enregistrée,
 * avec leur nouvelle position.
 * @param stages Colonnes, dans l'ordre affiché
 */
export function stageOrderChanges<T extends { position: number }>(
  stages: readonly T[],
): { stage: T; position: number }[] {
  return stages
    .map((stage, position) => ({ stage, position }))
    .filter(({ stage, position }) => stage.position !== position)
}

/**
 * Colonnes triées par position enregistrée, dans une nouvelle liste.
 * @param stages Colonnes
 */
export function sortStagesByPosition<T extends { position?: number }>(stages: readonly T[]): T[] {
  return [...stages].sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
}

/** Ce dont l'ordre des cartes a besoin du tableau. */
export interface TaskOrderSource {
  board: BoardLists
  stageIds: () => number[] // colonnes, dans l'ordre affiché
  expandedStageIds: () => number[] // colonnes dépliées, dans l'ordre affiché
  filterActive: () => boolean
}

/**
 * Ordre des cartes du tableau : enregistrement après un glisser-déposer, un
 * déplacement depuis le menu ou au clavier, un tri ou son annulation. Les
 * cartes reviennent à leur dernière place enregistrée si le serveur refuse.
 * @param source Colonnes locales et état du tableau
 */
export function useTaskOrder(source: TaskOrderSource) {
  const { board } = source
  const taskLists = board.lists
  const logger = getLogger()
  const taskStore = useTaskStore()
  const { t } = useI18n()
  const showError = useErrorToast()
  const showUndo = useUndoToast()

  /**
   * Enregistre l'ordre affiché des cartes : chaque tâche dont la colonne ou la
   * position diffère de l'état persisté est envoyée dans un seul batch.
   * @param columns Colonnes à enregistrer (toutes par défaut)
   * @returns Faux si l'enregistrement a échoué (rien n'a changé en base)
   */
  async function saveTaskOrder(columns: number[] = source.stageIds()): Promise<boolean> {
    // Comparaison avec le dernier état persisté, porté par les cartes locales
    const changes = board.orderChanges(columns)
    if (!changes.length) return true

    // Seuls les champs du déplacement sont envoyés, car renvoyer la tâche entière ferait
    // échouer tout le batch si une ancienne tâche a un titre vide (refusé par l'API)
    const modifiedTasks = changes.map(({ task, position, stageId }) => ({ id: task.id, position, stageId }))
    logger.debug('Mise à jour DnD des tâches', modifiedTasks)

    try {
      await taskStore.updateTaskBatch(modifiedTasks)
    } catch {
      return false
    }

    // Sauvegarde réussie : les cartes locales reflètent désormais l'état persisté
    board.commitOrder(changes)
    return true
  }

  /**
   * Remet les cartes à leur dernière place enregistrée, après un DnD refusé.
   */
  function restorePersistedTasks() {
    board.restorePersisted(source.stageIds())
  }

  /**
   * Enregistre l'ordre, ou remet les cartes en place avec un message si le serveur refuse.
   * @param columns Colonnes à enregistrer
   * @param failure Message affiché en cas d'échec
   */
  async function saveOrRestore(columns: number[] | undefined, failure: string) {
    if (await saveTaskOrder(columns)) return
    restorePersistedTasks()
    showError(failure)
  }

  /**
   * Listener quand une tâche est déposée dans une colonne
   */
  async function onTasksDrop() {
    await saveOrRestore(undefined, t('board.moveCanceled'))
  }

  /**
   * Déplace une carte, depuis son menu ou au clavier, dans une colonne (la sienne
   * ou une autre), puis enregistre l'ordre des colonnes touchées. La carte est
   * retrouvée par id dans les colonnes complètes : le déplacement marche aussi
   * sous filtre, où le glisser-déposer est désactivé.
   * @param taskId Id de la tâche
   * @param stageId Colonne d'arrivée
   * @param place Haut ou bas de la colonne, ou index dans la colonne d'arrivée
   * @param keepFocus Vrai pour rendre le focus au titre de la carte déplacée
   */
  async function moveTask(taskId: number, stageId: number, place: CardPlace, keepFocus = false) {
    if (!taskLists.has(stageId)) return
    const from = board.remove(taskId)
    if (!from) return

    const task = from.list[from.index]
    const list = [...(taskLists.get(stageId) ?? [])]
    list.splice(placeIndex(place, list.length), 0, task)
    taskLists.set(stageId, list)

    // La carte est recréée dans sa nouvelle place, le focus est à lui rendre
    if (keepFocus) {
      void nextTick(() =>
        document.querySelector<HTMLElement>(`[data-testid="task-card-open"][data-task-id="${taskId}"]`)?.focus(),
      )
    }

    await saveOrRestore([...new Set([from.stageId, stageId])], t('board.moveCanceled'))
  }

  /**
   * Alt+flèche sur le titre d'une carte, cf. keyMoveTarget.
   * @param task Tâche de la carte
   * @param direction Sens du déplacement
   */
  function moveCardByKey(task: Task, direction: MoveDirection) {
    const from = board.find(task.id)
    if (!from) return

    const slot = { stageId: from.stageId, index: from.index, count: from.list.length }
    const target = keyMoveTarget(slot, direction, source.expandedStageIds(), source.filterActive())
    if (target) void moveTask(task.id, target.stageId, target.place, true)
  }

  /**
   * Remet une colonne dans un ordre enregistré (annulation d'un tri), cf. reorderByIds.
   * @param stageId Id de la colonne
   * @param order Ids des tâches, dans l'ordre voulu
   */
  async function restoreStageOrder(stageId: number, order: number[]) {
    taskLists.set(stageId, reorderByIds(taskLists.get(stageId) ?? [], order))
    await saveOrRestore([stageId], t('board.undoFailed'))
  }

  /**
   * Trie les cartes d'une colonne et enregistre ce nouvel ordre. Le toast
   * permet de revenir à l'ordre d'avant.
   * @param stage Colonne triée
   * @param kind Tri choisi dans le menu de la colonne
   */
  async function sortStage(stage: Stage, kind: StageSort) {
    const list = taskLists.get(stage.id)
    if (!list) return

    const { sort, message } = STAGE_SORTS[kind]
    const sorted = sort(list)
    if (sorted.every((task, index) => task === list[index])) return

    const previousOrder = list.map((task) => task.id)
    taskLists.set(stage.id, sorted)
    if (!(await saveTaskOrder([stage.id]))) {
      restorePersistedTasks()
      showError(t('board.sortFailed'))
      return
    }

    showUndo(t(message), { detail: stage.name, undo: () => restoreStageOrder(stage.id, previousOrder) })
  }

  return { saveTaskOrder, onTasksDrop, moveTask, moveCardByKey, sortStage }
}

/**
 * Ordre des colonnes du tableau, enregistré après un glisser-déposer. Comme
 * pour les cartes, la position portée par chaque colonne est la dernière
 * persistée : elle n'est mise à jour qu'après la sauvegarde.
 * @param stages Colonnes affichées, réordonnées sur place par vuedraggable
 */
export function useStageOrder(stages: Ref<Stage[]>) {
  const logger = getLogger()
  const stageStore = useStageStore()
  const { t } = useI18n()
  const showError = useErrorToast()

  /**
   * Fin du glisser-déposer d'une colonne
   */
  async function onStagesDrop() {
    setDragging(false)

    const changes = stageOrderChanges(stages.value)
    if (!changes.length) return

    const modifiedStages = changes.map(({ stage, position }) => ({ id: stage.id, position }))
    logger.debug('Mise à jour DnD stages', modifiedStages)

    try {
      await stageStore.updateStageBatch(modifiedStages)
    } catch {
      stages.value = sortStagesByPosition(stages.value)
      showError(t('board.moveCanceled'))
      return
    }

    for (const { stage, position } of changes) {
      stage.position = position
    }
  }

  return { onStagesDrop }
}
