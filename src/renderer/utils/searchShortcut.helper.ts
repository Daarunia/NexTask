import { onBeforeUnmount, onMounted, toValue, type MaybeRefOrGetter } from 'vue'

/** Champ de recherche d'un composant monté, résolu au moment du raccourci. */
type SearchTarget = MaybeRefOrGetter<HTMLInputElement | null | undefined>

/** Champs de recherche des composants montés, dans l'ordre de montage. */
const targets: SearchTarget[] = []

/**
 * Ctrl+F, ou Cmd+F sur macOS, sans autre modificateur.
 * @param event Touche pressée
 * @returns Vrai pour le raccourci de recherche
 */
export function isSearchShortcut(
  event: Pick<KeyboardEvent, 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'key'>,
): boolean {
  return (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'f'
}

/**
 * Champ de recherche de la page affichée : le dernier monté encore présent dans
 * le document (un champ masqué par un `v-if` n'est plus connecté).
 * @returns Champ à focaliser, ou null si la page n'en a pas
 */
function currentTarget(): HTMLInputElement | null {
  for (let index = targets.length - 1; index >= 0; index--) {
    const input = toValue(targets[index])
    if (input?.isConnected) return input
  }
  return null
}

/**
 * Ctrl+F donne le focus au champ de recherche de la page et sélectionne son
 * texte. Ignoré sous un dialogue modal, qui garde la main sur le clavier, et
 * dans l'éditeur Markdown, qui ouvre sa propre recherche (touche déjà traitée).
 * @param event Touche pressée
 */
function onKeydown(event: KeyboardEvent) {
  if (event.defaultPrevented || !isSearchShortcut(event)) return
  if (document.querySelector('[aria-modal="true"]')) return

  event.preventDefault()
  const input = currentTarget()
  input?.focus()
  input?.select()
}

/**
 * Écoute Ctrl+F pour toute l'application, une seule fois (cf. AppShell.vue).
 * @returns Fonction qui retire l'écoute
 */
export function installSearchShortcut(): () => void {
  globalThis.addEventListener('keydown', onKeydown)
  return () => globalThis.removeEventListener('keydown', onKeydown)
}

/**
 * Déclare le champ de recherche d'une page : Ctrl+F lui donne le focus tant que
 * le composant est monté.
 * @param target Champ, en ref ou en getter (ex. `$el` d'un InputText)
 */
export function useSearchShortcut(target: SearchTarget) {
  onMounted(() => targets.push(target))
  onBeforeUnmount(() => {
    const index = targets.indexOf(target)
    if (index !== -1) targets.splice(index, 1)
  })
}
