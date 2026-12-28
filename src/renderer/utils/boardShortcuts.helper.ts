import { onBeforeUnmount, onMounted, type Ref } from 'vue'
import { isEditableTarget, isInOverlay } from './keyboard.helper'

/**
 * Vrai si la touche est le raccourci de nouvelle tâche : N seule, sans
 * modificateur ni répétition.
 * @param event Touche pressée
 */
export function isNewTaskKey(event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'repeat'>): boolean {
  return event.key.toLowerCase() === 'n' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.repeat
}

/**
 * Colonne d'une nouvelle tâche créée au clavier : celle de l'élément qui a le
 * focus, sinon la première colonne dépliée. Aucune si celle du focus est repliée.
 * @param focusedStageId Colonne de l'élément qui a le focus, `null` hors colonne
 * @param stageIds Colonnes, dans l'ordre affiché
 * @param isCollapsed Vrai si une colonne est repliée
 */
export function newTaskStageId(
  focusedStageId: number | null,
  stageIds: readonly number[],
  isCollapsed: (stageId: number) => boolean,
): number | null {
  const stageId = focusedStageId ?? stageIds.find((id) => !isCollapsed(id))
  if (stageId === undefined || isCollapsed(stageId)) return null
  return stageId
}

/**
 * Vrai si la molette doit faire défiler le tableau à l'horizontale : pas sur
 * une colonne dont les cartes débordent, qui défile alors à la verticale.
 * @param event Molette
 */
function scrollsBoard(event: WheelEvent): boolean {
  if (event.deltaY === 0) return false
  const list = (event.target as HTMLElement).closest('.task-list-scroll')
  return !list || list.scrollHeight <= list.clientHeight
}

/** Ce dont les raccourcis du tableau ont besoin. */
export interface BoardShortcutsSource {
  scrollContainer: Ref<HTMLElement | null> // zone qui défile à l'horizontale
  isBlocked: () => boolean // vrai pendant qu'un dialogue est ouvert
  stageIds: () => number[] // colonnes, dans l'ordre affiché
  isCollapsed: (stageId: number) => boolean
  createTask: (stageId: number) => void
}

/**
 * Raccourcis du tableau, posés au montage et retirés au démontage :
 * - N : nouvelle tâche dans la colonne de l'élément qui a le focus (une carte,
 *   un bouton de la colonne), sinon dans la première colonne dépliée. Ignoré
 *   pendant une saisie, dans un menu ou un dialogue ouvert ;
 * - molette : défilement horizontal du tableau, sauf sur une colonne qui déborde.
 * @param source Tableau et action de création
 */
export function useBoardShortcuts(source: BoardShortcutsSource) {
  /**
   * Raccourci N.
   * @param event Touche pressée
   */
  function onBoardKeydown(event: KeyboardEvent) {
    if (!isNewTaskKey(event)) return
    if (event.defaultPrevented || source.isBlocked() || isEditableTarget(event.target) || isInOverlay(event.target)) {
      return
    }

    const focused = document.activeElement?.closest<HTMLElement>('[data-stage-id]')?.dataset.stageId
    const stageId = newTaskStageId(focused ? Number(focused) : null, source.stageIds(), source.isCollapsed)
    if (stageId === null) return

    event.preventDefault()
    source.createTask(stageId)
  }

  onMounted(() => globalThis.addEventListener('keydown', onBoardKeydown))
  onBeforeUnmount(() => globalThis.removeEventListener('keydown', onBoardKeydown))

  onMounted(() => {
    const el = source.scrollContainer.value
    if (!el) return

    const onWheel = (event: WheelEvent) => {
      if (!scrollsBoard(event)) return
      el.scrollLeft += event.deltaY
      event.preventDefault()
    }

    el.addEventListener('wheel', onWheel, { passive: false })
    onBeforeUnmount(() => el.removeEventListener('wheel', onWheel))
  })
}
