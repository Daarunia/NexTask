import { onBeforeUnmount, type Ref } from 'vue'
import { TASK_DIALOG_DEFAULT_WIDTH, TASK_DIALOG_MAX_WIDTH } from '@core/shared/settings.constants'

/** Marges gardées autour du dialogue, en px (1rem de chaque côté). */
const DIALOG_MARGIN = 32

/** Pas d'un élargissement au clavier, en px. */
export const DIALOG_WIDTH_KEY_STEP = 32

/** Bord du dialogue saisi pour l'élargir. */
export type DialogResizeSide = 'left' | 'right'

/**
 * Largeur bornée du dialogue : jamais sous la largeur par défaut (l'élargissement
 * seul est proposé), ni au-delà du maximum ou de la fenêtre moins ses marges.
 * @param width Largeur demandée, en px
 * @param viewportWidth Largeur de la fenêtre, en px
 * @returns Largeur arrondie au pixel
 */
export function clampDialogWidth(width: number, viewportWidth: number): number {
  const max = Math.max(TASK_DIALOG_DEFAULT_WIDTH, Math.min(TASK_DIALOG_MAX_WIDTH, viewportWidth - DIALOG_MARGIN))
  return Math.round(Math.min(Math.max(width, TASK_DIALOG_DEFAULT_WIDTH), max))
}

/**
 * Élargissement d'un dialogue PrimeVue par ses bords gauche et droit, à la
 * souris ou aux flèches du clavier. Un dialogue centré grandit des deux côtés :
 * la largeur change donc du double du déplacement, pour que le bord suive le
 * pointeur. Déplacé (position fixe), il grandit du côté du bord saisi.
 * @param width Largeur affichée, null pour la largeur par défaut
 * @param save Enregistre la largeur une fois le geste terminé
 */
export function useDialogWidthResize(width: Ref<number | null>, save: (width: number | null) => void) {
  // Fin du geste en cours, pour le cas où le dialogue se ferme pendant le geste
  let stopGesture: (() => void) | undefined

  /**
   * Début d'un glissé sur un bord.
   * @param event Appui sur la poignée
   * @param side Bord saisi
   */
  function start(event: PointerEvent, side: DialogResizeSide) {
    const handle = event.currentTarget as HTMLElement
    const dialog = handle.closest<HTMLElement>('.p-dialog')
    if (event.button !== 0 || !dialog) return

    // Sans sélection de texte ni glissé du dialogue pendant le geste
    event.preventDefault()
    event.stopPropagation()
    handle.setPointerCapture(event.pointerId)

    const startX = event.clientX
    const box = dialog.getBoundingClientRect()
    const centered = getComputedStyle(dialog).position !== 'fixed'
    const direction = side === 'right' ? 1 : -1

    const onMove = (move: PointerEvent) => {
      const delta = (move.clientX - startX) * direction
      const next = clampDialogWidth(box.width + (centered ? 2 : 1) * delta, globalThis.innerWidth)
      width.value = next === TASK_DIALOG_DEFAULT_WIDTH ? null : next
      // Déplacé et saisi à gauche : le bord droit reste en place
      if (!centered && side === 'left') dialog.style.left = `${box.left - (next - box.width)}px`
    }

    const onEnd = () => {
      handle.removeEventListener('pointermove', onMove)
      handle.removeEventListener('pointerup', onEnd)
      handle.removeEventListener('pointercancel', onEnd)
      stopGesture = undefined
      save(width.value)
    }

    handle.addEventListener('pointermove', onMove)
    handle.addEventListener('pointerup', onEnd)
    handle.addEventListener('pointercancel', onEnd)
    stopGesture = onEnd
  }

  /**
   * Flèches sur une poignée : celle qui s'éloigne du dialogue l'élargit,
   * l'autre le rétrécit, jusqu'à la largeur par défaut.
   * @param event Touche pressée
   * @param side Bord de la poignée
   */
  function onKeydown(event: KeyboardEvent, side: DialogResizeSide) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()

    const outward = (event.key === 'ArrowRight') === (side === 'right')
    const current = width.value ?? TASK_DIALOG_DEFAULT_WIDTH
    const next = clampDialogWidth(
      current + (outward ? DIALOG_WIDTH_KEY_STEP : -DIALOG_WIDTH_KEY_STEP),
      globalThis.innerWidth,
    )
    width.value = next === TASK_DIALOG_DEFAULT_WIDTH ? null : next
    save(width.value)
  }

  /** Double-clic sur une poignée : retour à la largeur par défaut. */
  function reset() {
    width.value = null
    save(null)
  }

  onBeforeUnmount(() => stopGesture?.())

  return { start, onKeydown, reset }
}
