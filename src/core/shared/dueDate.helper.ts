import { dayKey, dayOffset, dayState, parseDayKey, type DayState } from './day.helper.js'

/**
 * Échéance des tâches, partagée entre le serveur, le renderer et le serveur MCP.
 *
 * Une échéance est un jour local sans heure, gardé en clé `YYYY-MM-DD` partout
 * (base, API, export) : aucun fuseau ne la décale, et deux clés se comparent dans
 * l'ordre des dates. L'heure courante est toujours passée en paramètre.
 */

/** Forme d'une échéance, la validité du jour étant contrôlée à part (cf. isDueDate). */
export const DUE_DATE_PATTERN = String.raw`^[1-9]\d{3}-\d{2}-\d{2}$`

// Dernier jour représentable par une clé à quatre chiffres d'année
const LAST_DAY = '9999-12-31'

/** Dates d'une tâche, telles que le renderer (`Date` ou ISO) et l'API (ISO) les portent. */
export interface TaskDates {
  startDate?: Date | string | null
  dueDate?: string | null
}

/** Place du jour de début d'une tâche : `started` s'il est passé sans que la tâche soit en retard. */
export type StartState = DayState | 'started'

/**
 * Vrai pour un jour réel au format `YYYY-MM-DD` (pas de 30 février).
 * @param value Texte à contrôler
 */
export function isDueDate(value: string): boolean {
  return new RegExp(DUE_DATE_PATTERN).test(value) && dayKey(parseDayKey(value)) === value
}

/**
 * Clé d'un jour décalée d'un nombre de jours du calendrier, ramenée au dernier
 * jour représentable au-delà de l'an 9999.
 * @param key Clé `YYYY-MM-DD`
 * @param days Jours à ajouter, négatif pour reculer
 */
export function shiftDayKey(key: string, days: number): string {
  const date = parseDayKey(key)
  date.setDate(date.getDate() + days)
  return date.getFullYear() > 9999 ? LAST_DAY : dayKey(date)
}

/**
 * Vrai si l'échéance précède le jour de début, faux s'il manque l'une des deux dates.
 * @param startDate Date de début
 * @param dueDate Échéance
 */
export function isDueBeforeStart(startDate: Date | null, dueDate: string | null): boolean {
  return !!startDate && !!dueDate && dueDate < dayKey(startDate)
}

/**
 * Échéance d'une tâche dont la date de début est déplacée. Inchangée tant que le
 * nouveau début ne la dépasse pas, sinon décalée du même nombre de jours que lui.
 * Une tâche qui n'avait pas de date de début la prend le jour de ce début.
 * @param dueDate Échéance actuelle
 * @param from Date de début actuelle
 * @param to Nouvelle date de début
 */
export function movedDueDate(dueDate: string, from: Date | null, to: Date): string {
  const startDay = dayKey(to)
  if (dueDate >= startDay) return dueDate
  const shifted = from ? shiftDayKey(dueDate, dayOffset(to, from)) : startDay
  // Clés comparées en texte, Math.max ne prend que des nombres
  if (shifted < startDay) return startDay
  return shifted
}

/**
 * Jours entre le début et l'échéance d'une tâche, gardés par sa série. Null si
 * l'une des deux dates manque.
 * @param startDate Date de début
 * @param dueDate Échéance
 */
export function dueOffsetDays(startDate: Date | null, dueDate: string | null): number | null {
  return startDate && dueDate ? Math.max(0, dayOffset(parseDayKey(dueDate), startDate)) : null
}

/**
 * Échéance d'une occurrence, à l'écart gardé par sa série. Null sans échéance.
 * @param startDate Date de début de l'occurrence
 * @param offsetDays Jours entre le début et l'échéance
 */
export function occurrenceDueDate(startDate: Date, offsetDays: number | null): string | null {
  return offsetDays === null ? null : shiftDayKey(dayKey(startDate), offsetDays)
}

/**
 * Place d'une échéance par rapport à aujourd'hui.
 * @param dueDate Échéance
 * @param now Maintenant
 */
export function dueState(dueDate: string, now: Date): DayState {
  return dayState(parseDayKey(dueDate), now)
}

/**
 * Jour dont le passage met la tâche en retard, son échéance, ou sa date de début
 * si elle n'en a pas. Null pour une tâche sans date.
 * @param task Tâche
 */
export function lateAfter(task: TaskDates): Date | null {
  if (task.dueDate) return parseDayKey(task.dueDate)
  return task.startDate ? new Date(task.startDate) : null
}

/**
 * Vrai si la tâche est en retard, règle commune à toute l'app. Avec une échéance,
 * une fois ce jour terminé, même si la tâche a commencé avant. Sans échéance, dès
 * le lendemain de sa date de début.
 * @param task Tâche
 * @param now Maintenant
 */
export function isOverdue(task: TaskDates, now: Date): boolean {
  const day = lateAfter(task)
  return !!day && dayOffset(day, now) < 0
}

/**
 * Place du jour de début, pour la couleur de sa pastille. Passé, il ne signale un
 * retard (`past`) que sur une tâche sans échéance, sinon celle-ci s'en charge.
 * Null sans date de début.
 * @param task Tâche
 * @param now Maintenant
 */
export function startState(task: TaskDates, now: Date): StartState | null {
  if (!task.startDate) return null
  const state = dayState(new Date(task.startDate), now)
  return state === 'past' && task.dueDate ? 'started' : state
}

/**
 * Vrai si le début ou l'échéance de la tâche tombe entre deux jours, comptés
 * depuis aujourd'hui et compris.
 * @param task Tâche
 * @param first Premier jour (0 aujourd'hui, 1 demain)
 * @param last Dernier jour
 * @param now Maintenant
 */
export function isDatedWithin(task: TaskDates, first: number, last: number, now: Date): boolean {
  const days = [
    ...(task.startDate ? [new Date(task.startDate)] : []),
    ...(task.dueDate ? [parseDayKey(task.dueDate)] : []),
  ]
  return days.some((day) => {
    const offset = dayOffset(day, now)
    return offset >= first && offset <= last
  })
}
