import type { Task } from '../types/task.types'

/**
 * Colonnes telles qu'affichées. Sans filtre, ce sont les colonnes complètes
 * elles-mêmes : chaque colonne reçoit alors le tableau d'origine, que
 * vuedraggable modifie sur place. Avec un filtre, des copies filtrées, jamais
 * modifiées puisque le DnD est désactivé.
 * @param lists Colonnes complètes, seule source des positions et du DnD
 * @param filterActive Vrai si un filtre est actif
 * @param matches Vrai si une carte passe le filtre
 */
export function visibleTaskLists(
  lists: Map<number, Task[]>,
  filterActive: boolean,
  matches: (task: Task) => boolean,
): Map<number, Task[]> {
  if (!filterActive) return lists

  const map = new Map<number, Task[]>()
  for (const [stageId, list] of lists) {
    map.set(stageId, list.filter(matches))
  }
  return map
}

/**
 * Vrai si un filtre est actif et ne laisse aucune carte visible.
 * @param visible Colonnes telles qu'affichées
 * @param filterActive Vrai si un filtre est actif
 */
export function isFilterEmpty(visible: Map<number, readonly Task[]>, filterActive: boolean): boolean {
  return filterActive && [...visible.values()].every((list) => list.length === 0)
}

/**
 * Compteur d'une colonne : cartes visibles, sur le total quand un filtre est actif.
 * @param visible Nombre de cartes affichées
 * @param total Nombre de cartes de la colonne
 * @param filterActive Vrai si un filtre est actif
 */
export function stageCountLabel(visible: number, total: number, filterActive: boolean): string {
  return filterActive ? `${visible}/${total}` : String(visible)
}
