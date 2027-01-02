import { DEFAULT_START_HOUR, dayOffset } from '@core/shared/day.helper'
import { intlLocale } from '../i18n'
import type { Task } from '../types/task.types'

/**
 * Dates affichées sur les cartes du tableau (date de début d'une tâche),
 * dans la langue active, relatives au jour courant.
 */

// Jours calendaires locaux, partagés avec le serveur MCP (retards, agenda)
export { dayOffset, dayState, type DayState } from '@core/shared/day.helper'

/**
 * Première lettre en capitale, selon la langue (« aujourd’hui » → « Aujourd’hui »).
 * @param text Texte
 */
export function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase(intlLocale()) + text.slice(1)
}

/**
 * Jour seul d'une date, au format court des cartes : « Demain », « 22 oct. »,
 * avec l'année si ce n'est pas l'année en cours.
 * @param date Date affichée
 * @param now Maintenant
 */
export function shortDayLabel(date: Date, now: Date): string {
  const locale = intlLocale()
  const offset = dayOffset(date, now)

  if (Math.abs(offset) <= 1) {
    return capitalize(new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(offset, 'day'))
  }

  const sameYear = date.getFullYear() === now.getFullYear()
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  }).format(date)
}

/**
 * Libellé court d'une date pour une carte. Hier, aujourd'hui et demain sont
 * écrits en toutes lettres avec l'heure, les autres dates en jour et mois
 * (« 22 oct., 09:00 »), avec l'année si ce n'est pas l'année en cours.
 * @param date Date affichée
 * @param now Maintenant
 */
export function shortDateLabel(date: Date, now: Date): string {
  const day = shortDayLabel(date, now)
  const isNear = Math.abs(dayOffset(date, now)) <= 1
  return isNear || date.getFullYear() === now.getFullYear() ? `${day}, ${timeLabel(date)}` : day
}

/**
 * Tâches triées par date de début, la plus proche en premier. Les tâches sans
 * date suivent, dans leur ordre actuel, comme les tâches de même date (tri stable).
 * @param tasks Tâches d'une colonne, dans l'ordre affiché
 * @returns Une nouvelle liste, celle reçue n'est pas modifiée
 */
export function sortByStartDate<T extends Pick<Task, 'startDate'>>(tasks: readonly T[]): T[] {
  const time = (task: T) => (task.startDate ? new Date(task.startDate).getTime() : Infinity)
  return [...tasks].sort((a, b) => {
    const [ta, tb] = [time(a), time(b)]
    if (ta === tb) return 0
    return ta < tb ? -1 : 1
  })
}

/**
 * Date complète, pour une infobulle (« jeudi 22 octobre 2026 à 09:00 »).
 * @param date Date affichée
 */
export function longDateLabel(date: Date): string {
  return new Intl.DateTimeFormat(intlLocale(), { dateStyle: 'full', timeStyle: 'short' }).format(date)
}

/** Jours proposés pour replanifier une tâche depuis sa carte. */
export type QuickDay = 'today' | 'tomorrow' | 'nextMonday'

/**
 * Nouvelle date de début d'une tâche replanifiée sur un jour proposé : ce jour,
 * à l'heure de sa date actuelle, ou à 09:00 si elle n'en a pas. « Lundi
 * prochain » est le lundi qui suit, à sept jours un lundi.
 * @param day Jour choisi
 * @param current Date de début actuelle de la tâche
 * @param now Maintenant
 */
export function quickStartDate(day: QuickDay, current: Date | null, now: Date): Date {
  const date = new Date(now)
  if (day === 'tomorrow') date.setDate(date.getDate() + 1)
  if (day === 'nextMonday') date.setDate(date.getDate() + ((8 - date.getDay()) % 7 || 7))

  if (current) date.setHours(current.getHours(), current.getMinutes(), 0, 0)
  else date.setHours(DEFAULT_START_HOUR, 0, 0, 0)
  return date
}

/**
 * Heure seule, dans la langue active (« 09:00 », « 9:00 AM »).
 * @param date Date affichée
 */
export function timeLabel(date: Date): string {
  return new Intl.DateTimeFormat(intlLocale(), { timeStyle: 'short' }).format(date)
}

/**
 * Jour seul, sans l'heure (« 22 octobre 2026 »).
 * @param date Date affichée
 */
export function dayLabel(date: Date): string {
  return new Intl.DateTimeFormat(intlLocale(), { dateStyle: 'long' }).format(date)
}
