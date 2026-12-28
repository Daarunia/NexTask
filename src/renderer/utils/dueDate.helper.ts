import { dayKey } from '@core/shared/day.helper'
import { intlLocale } from '../i18n'
import type { Task } from '../types/task.types'
import { quickStartDate, type QuickDay } from './date.helper'

/**
 * Échéance des tâches dans l'interface : tri d'une colonne, jours proposés et
 * libellé. Les règles (retard, décalage) sont dans shared/dueDate.helper.
 */

/**
 * Tâches triées par échéance, la plus proche en premier. Les tâches sans échéance
 * suivent, dans leur ordre actuel, comme celles de même échéance (tri stable).
 * @param tasks Tâches d'une colonne, dans l'ordre affiché
 * @returns Une nouvelle liste, celle reçue n'est pas modifiée
 */
export function sortByDueDate<T extends Pick<Task, 'dueDate'>>(tasks: readonly T[]): T[] {
  return [...tasks].sort((a, b) => {
    if (a.dueDate === b.dueDate) return 0
    if (!a.dueDate) return b.dueDate ? 1 : 0
    if (!b.dueDate) return -1
    // Clés `YYYY-MM-DD`, dans l'ordre des dates
    return a.dueDate < b.dueDate ? -1 : 1
  })
}

/**
 * Échéance d'un jour proposé dans le menu d'une carte, les mêmes jours que pour la date de début.
 * @param day Jour choisi
 * @param now Maintenant
 */
export function quickDueDate(day: QuickDay, now: Date): string {
  return dayKey(quickStartDate(day, null, now))
}

/**
 * Jour complet, sans l'heure, pour une infobulle (« jeudi 22 octobre 2026 »).
 * @param date Jour affiché
 */
export function fullDayLabel(date: Date): string {
  return new Intl.DateTimeFormat(intlLocale(), { dateStyle: 'full' }).format(date)
}
