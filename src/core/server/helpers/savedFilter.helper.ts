import type { Prisma, SavedFilter } from '../../prisma/generated/prisma/client.js'
import type { FilterCriteria } from '../../shared/savedFilter.helper.js'
import { TASK_STATUSES, type TaskStatus } from '../../shared/search.helper.js'
import { PRIORITY_LEVELS, type PriorityLevel } from '../../shared/task.constants.js'

/**
 * Passage des filtres enregistrés de la base (états et priorités en texte,
 * tags en relation) à la forme de l'API, partagé par leurs routes et l'export.
 */

/** Tags d'un filtre, réduits à leurs ids. */
export const savedFilterInclude = {
  tags: { select: { id: true }, orderBy: { id: 'asc' } },
} satisfies Prisma.SavedFilterInclude

/** Filtre enregistré, tel que renvoyé par l'API. */
export interface SavedFilterResponse {
  id: number
  name: string
  position: number
  criteria: FilterCriteria
}

/**
 * États connus d'une liste, sans doublon, dans l'ordre de `TASK_STATUSES`.
 *
 * @param values Valeurs lues en base ou dans un fichier
 */
export function knownStatuses(values: readonly string[]): TaskStatus[] {
  return TASK_STATUSES.filter((status) => values.includes(status))
}

/**
 * Priorités connues d'une liste, sans doublon, de la plus forte à la plus faible.
 *
 * @param values Valeurs lues en base ou dans un fichier
 */
export function knownPriorities(values: readonly string[]): PriorityLevel[] {
  return PRIORITY_LEVELS.filter((priority) => values.includes(priority))
}

/**
 * Met un filtre de la base à la forme de l'API.
 *
 * @param filter Filtre lu avec `savedFilterInclude`
 */
export function toSavedFilter(filter: SavedFilter & { tags: { id: number }[] }): SavedFilterResponse {
  return {
    id: filter.id,
    name: filter.name,
    position: filter.position,
    criteria: {
      query: filter.query,
      tagIds: filter.tags.map((tag) => tag.id),
      statuses: knownStatuses(filter.statuses.split(',')),
      priorities: knownPriorities(filter.priorities.split(',')),
    },
  }
}
