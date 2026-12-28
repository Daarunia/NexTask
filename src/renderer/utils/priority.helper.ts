import { DEFAULT_TASK_PRIORITY, TASK_PRIORITIES } from '@core/shared/task.constants'
import type { Task } from '../types/task.types'

/**
 * Vrai si la tâche a une priorité, donc un repère sur sa carte.
 * @param task Tâche
 */
export function hasPriority(task: Pick<Task, 'priority'>): boolean {
  return (task.priority ?? DEFAULT_TASK_PRIORITY) !== DEFAULT_TASK_PRIORITY
}

/**
 * Tâches triées par priorité, la plus forte en premier et celles sans priorité à
 * la fin. À priorité égale, l'ordre actuel est gardé (tri stable).
 * @param tasks Tâches d'une colonne, dans l'ordre affiché
 * @returns Une nouvelle liste, celle reçue n'est pas modifiée
 */
export function sortByPriority<T extends Pick<Task, 'priority'>>(tasks: readonly T[]): T[] {
  const rank = (task: T) => TASK_PRIORITIES.indexOf(task.priority ?? DEFAULT_TASK_PRIORITY)
  return [...tasks].sort((a, b) => rank(b) - rank(a))
}
