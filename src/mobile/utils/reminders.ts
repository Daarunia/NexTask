import type { Task } from '../../renderer/types/task.types'

/** Rappel à programmer sur le téléphone. */
export interface PlannedReminder {
  id: number // id de la tâche, aussi celui de la notification
  title: string
  at: Date
}

/**
 * Rappels programmés au plus : Android refuse plus de 500 alarmes par app, et
 * les plus lointains seront programmés à une ouverture suivante.
 */
export const MAX_REMINDERS = 200

/**
 * Rappels à venir des tâches actives : à leur date de début, ou à l'heure d'un
 * report fait sur un autre appareil. Un rappel passé n'est pas rattrapé.
 *
 * @param tasks Tâches du cache
 * @param now Instant de référence
 */
export function plannedReminders(tasks: readonly Task[], now: Date): PlannedReminder[] {
  return tasks
    .flatMap((task) => {
      if (task.isHistorized) return []
      const due = [task.startDate, task.remindAt]
        .flatMap((value) => (value ? [new Date(value)] : []))
        .filter((date) => date > now)
        .sort((a, b) => a.getTime() - b.getTime())
      return due.length ? [{ id: task.id, title: task.title, at: due[0] }] : []
    })
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .slice(0, MAX_REMINDERS)
}

/**
 * Écart entre les rappels déjà programmés et ceux voulus.
 *
 * @param pending Rappels programmés
 * @param wanted Rappels voulus
 * @returns Ids à annuler (retirés, déplacés ou renommés) et rappels à programmer
 */
export function reminderChanges(
  pending: readonly PlannedReminder[],
  wanted: readonly PlannedReminder[],
): { cancel: number[]; schedule: PlannedReminder[] } {
  const key = (reminder: PlannedReminder) => `${reminder.id}|${reminder.at.getTime()}|${reminder.title}`
  const pendingKeys = new Set(pending.map(key))
  const wantedKeys = new Set(wanted.map(key))
  return {
    cancel: pending.filter((reminder) => !wantedKeys.has(key(reminder))).map((reminder) => reminder.id),
    schedule: wanted.filter((reminder) => !pendingKeys.has(key(reminder))),
  }
}
