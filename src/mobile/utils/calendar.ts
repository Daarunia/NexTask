import { shiftDays } from '../../renderer/utils/planning.helper'

/** Période affichée par le planning. */
export type CalendarScale = 'month' | 'week'

/**
 * Premier jour de la semaine d'une date, à minuit.
 *
 * @param date Date
 * @param firstDay Premier jour de la semaine (0 pour dimanche, 1 pour lundi)
 */
export function weekStart(date: Date, firstDay = 1): Date {
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  return shiftDays(day, -((day.getDay() - firstDay + 7) % 7))
}

/**
 * Jours affichés : la semaine, ou les semaines entières qui couvrent le mois.
 *
 * @param anchor Date affichée
 * @param scale Mois ou semaine
 */
export function calendarDays(anchor: Date, scale: CalendarScale): Date[] {
  const first = weekStart(scale === 'week' ? anchor : new Date(anchor.getFullYear(), anchor.getMonth(), 1))
  const last = scale === 'week' ? first : weekStart(new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0))
  const days: Date[] = []
  for (let week = first; week <= last; week = shiftDays(week, 7)) {
    for (let offset = 0; offset < 7; offset++) days.push(shiftDays(week, offset))
  }
  return days
}

/**
 * Date affichée après un pas en avant ou en arrière. Le 31 passe au dernier jour
 * d'un mois plus court.
 *
 * @param anchor Date affichée
 * @param scale Mois ou semaine
 * @param step 1 pour la période suivante, -1 pour la précédente
 */
export function shiftPeriod(anchor: Date, scale: CalendarScale, step: 1 | -1): Date {
  if (scale === 'week') return shiftDays(anchor, 7 * step)
  const lastDay = new Date(anchor.getFullYear(), anchor.getMonth() + step + 1, 0).getDate()
  return new Date(anchor.getFullYear(), anchor.getMonth() + step, Math.min(anchor.getDate(), lastDay))
}
