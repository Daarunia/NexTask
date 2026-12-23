/**
 * Priorité des tâches, partagée entre le main, le renderer et les tests.
 * Fichier sans import, cf. settings.constants.ts.
 */

/** Priorités d'une tâche, de la plus faible à la plus forte (l'ordre sert au tri, cf. sortByPriority). */
export const TASK_PRIORITIES = ['none', 'low', 'medium', 'high'] as const

/** Priorité d'une tâche, `none` par défaut. */
export type TaskPriority = (typeof TASK_PRIORITIES)[number]

/** Priorité d'une tâche qui n'en a pas reçu. */
export const DEFAULT_TASK_PRIORITY: TaskPriority = 'none'

/** Niveau de priorité affiché sur une carte et proposé en filtre, donc sans `none`. */
export type PriorityLevel = Exclude<TaskPriority, 'none'>

/** Niveaux de priorité, du plus fort au plus faible, dans l'ordre des filtres proposés. */
export const PRIORITY_LEVELS: readonly PriorityLevel[] = ['high', 'medium', 'low']
