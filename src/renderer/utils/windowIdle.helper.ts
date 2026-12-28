import { useBoardFilterStore } from '../stores/BoardFilter'
import { usePlanningStore } from '../stores/Planning'
import { useSettingsStore } from '../stores/Settings'
import { hasPendingWrites } from './api.helper'
import { latestUndoMessage } from './toast.helper'

/**
 * Fenêtre masquée dans la zone de notification : le main demande si elle peut
 * être fermée pour libérer sa mémoire (cf. main/system/windowRelease). Elle ne
 * l'est que si rien ne serait perdu, et reste en place au moindre doute.
 *
 * Un champ modifié à la main bloque la libération tant qu'il est affiché et
 * rempli, où qu'il soit dans l'app : un nouveau champ est donc couvert sans rien
 * déclarer. Les éditeurs qui s'enregistrent seuls lèvent ce blocage en exposant
 * leur état dans `data-autosave` (`saved` une fois tout accepté par le serveur).
 */

/** Dialogues, volets et bulles ouverts, avec ou sans saisie. */
const OVERLAYS = '[role="dialog"], [role="alertdialog"], .p-dialog, .p-drawer, .p-popover, .p-confirmpopup'

// Champs modifiés par l'utilisateur, oubliés une fois retirés de la page
const editedFields = new Set<HTMLElement>()

/**
 * Retient le champ modifié
 * @param event Saisie, collage, suppression…
 */
function onInput(event: Event) {
  if (event.target instanceof HTMLElement) editedFields.add(event.target)
}

/**
 * Texte d'un champ ou d'un éditeur
 * @param field Champ modifié
 */
function fieldText(field: HTMLElement): string {
  return 'value' in field ? String(field.value) : (field.textContent ?? '')
}

/**
 * Vrai si un champ modifié est encore affiché et rempli, hors d'un éditeur qui
 * a tout enregistré
 */
function hasEditedField(): boolean {
  for (const field of editedFields) {
    if (!field.isConnected) editedFields.delete(field)
  }
  return [...editedFields].some(
    (field) => fieldText(field).trim() !== '' && !field.closest('[data-autosave]')?.matches('[data-autosave="saved"]'),
  )
}

/**
 * Vrai si un filtre qui n'est pas mémorisé dans les paramètres est en place
 */
function hasSessionFilter(): boolean {
  const filter = useBoardFilterStore()
  const forgottenTags = filter.tagIds.length > 0 && !useSettingsStore().rememberTagFilter
  return (
    filter.query !== '' ||
    filter.statuses.length > 0 ||
    filter.priorities.length > 0 ||
    forgottenTags ||
    usePlanningStore().boardIds.length > 0
  )
}

/**
 * Vrai si la fenêtre peut être fermée sans rien perdre
 */
export function isWindowIdle(): boolean {
  return (
    !hasPendingWrites() &&
    latestUndoMessage() === undefined &&
    document.querySelector(OVERLAYS) === null &&
    document.querySelector('[data-autosave]:not([data-autosave="saved"])') === null &&
    !hasEditedField() &&
    !hasSessionFilter()
  )
}

/**
 * Suit les saisies et répond aux demandes du main
 * @returns Fonction qui arrête le suivi
 */
export function installWindowIdleCheck(): () => void {
  document.addEventListener('input', onInput, true)
  const stopAnswering = globalThis.appWindow.onIdleCheck(isWindowIdle)

  return () => {
    document.removeEventListener('input', onInput, true)
    editedFields.clear()
    stopAnswering()
  }
}
