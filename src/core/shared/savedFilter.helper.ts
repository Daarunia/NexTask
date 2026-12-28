import { searchTerms, type TaskStatus } from './search.helper.js'
import type { PriorityLevel } from './task.constants.js'

/**
 * Critères des filtres enregistrés, partagés entre le serveur et le renderer.
 * Fonctions pures, sans import Node.
 */

/** Critères du filtre du tableau (cf. store BoardFilter). */
export interface FilterCriteria {
  query: string
  tagIds: number[]
  statuses: TaskStatus[]
  priorities: PriorityLevel[]
}

/**
 * Clé de comparaison d'un nom de filtre, sans tenir compte de la casse (cf. boardKey).
 *
 * @param name Nom du filtre, déjà nettoyé
 */
export function savedFilterKey(name: string): string {
  return name.toLowerCase()
}

/**
 * Vrai si les critères filtrent quelque chose. Sans aucun critère, toutes les
 * tâches passeraient. Un texte sans aucun mot n'en est pas un.
 *
 * @param criteria Critères à tester
 */
export function hasCriteria(criteria: FilterCriteria): boolean {
  return (
    searchTerms(criteria.query).length > 0 ||
    criteria.tagIds.length > 0 ||
    criteria.statuses.length > 0 ||
    criteria.priorities.length > 0
  )
}

/**
 * Vrai si deux listes ont les mêmes valeurs, sans tenir compte de l'ordre ni des doublons.
 *
 * @param a Première liste
 * @param b Seconde liste
 */
function sameValues<T>(a: readonly T[], b: readonly T[]): boolean {
  const left = new Set(a)
  const right = new Set(b)
  return left.size === right.size && [...left].every((value) => right.has(value))
}

/**
 * Vrai si deux jeux de critères gardent les mêmes tâches. L'ordre de choix des
 * tags, états et priorités ne compte pas, ni la casse, les accents et l'ordre
 * des mots du texte.
 *
 * @param a Premiers critères
 * @param b Seconds critères
 */
export function sameCriteria(a: FilterCriteria, b: FilterCriteria): boolean {
  return (
    sameValues(searchTerms(a.query), searchTerms(b.query)) &&
    sameValues(a.tagIds, b.tagIds) &&
    sameValues(a.statuses, b.statuses) &&
    sameValues(a.priorities, b.priorities)
  )
}
