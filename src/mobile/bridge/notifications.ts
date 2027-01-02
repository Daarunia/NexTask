import { LocalNotifications } from '@capacitor/local-notifications'
import { getLogger } from '../../renderer/utils/logger'
import { type PlannedReminder, reminderChanges } from '../utils/reminders'

/**
 * Rappels du téléphone, programmés auprès d'Android à partir des tâches lues :
 * ils sonnent app fermée. Le serveur n'en sait rien (`/reminders/claim` n'est pas
 * appelé), l'ordinateur sonne donc aussi.
 */

const CHANNEL_ID = 'reminders'

const openListeners = new Set<(taskId: number) => void>()
let pendingTask: number | null = null // tâche touchée avant le montage de la page

/** Installe le pont `notifications` : la tâche d'un rappel touché s'ouvre. */
export async function installNotifications(): Promise<void> {
  globalThis.notifications = {
    takePendingTask: async () => {
      const taskId = pendingTask
      pendingTask = null
      return taskId
    },
    onOpenTask: (callback) => {
      openListeners.add(callback)
      return () => openListeners.delete(callback)
    },
  }
  await LocalNotifications.addListener('localNotificationActionPerformed', ({ notification }) => {
    if (openListeners.size) for (const listener of openListeners) listener(notification.id)
    else pendingTask = notification.id
  })
}

/** Textes des rappels, dans la langue de l'interface. */
export interface ReminderTexts {
  channel: string // nom du canal dans les réglages d'Android
  title: string
}

// Une mise à jour à la fois : deux comparaisons simultanées programmeraient en double
let queue: Promise<void> = Promise.resolve()

/**
 * Aligne les rappels programmés sur ceux voulus. La permission n'est demandée
 * qu'au premier rappel à programmer.
 *
 * @param wanted Rappels voulus, vide pour tout retirer
 * @param texts Textes des rappels
 */
export function syncReminders(wanted: PlannedReminder[], texts: ReminderTexts): Promise<void> {
  queue = queue
    .then(() => apply(wanted, texts))
    .catch((error: unknown) => {
      getLogger().error('[rappels] Programmation impossible :', error)
    })
  return queue
}

async function apply(wanted: PlannedReminder[], texts: ReminderTexts): Promise<void> {
  const { notifications } = await LocalNotifications.getPending()
  const pending = notifications.flatMap(({ id, body, schedule }) =>
    schedule?.at ? [{ id, title: body, at: new Date(schedule.at) }] : [],
  )
  const { cancel, schedule } = reminderChanges(pending, wanted)
  if (cancel.length) await LocalNotifications.cancel({ notifications: cancel.map((id) => ({ id })) })
  if (!schedule.length) return

  let { display } = await LocalNotifications.checkPermissions()
  if (display.startsWith('prompt')) ({ display } = await LocalNotifications.requestPermissions())
  if (display !== 'granted') return

  await LocalNotifications.createChannel({ id: CHANNEL_ID, name: texts.channel, importance: 4 }).catch(() => undefined)
  await LocalNotifications.schedule({
    notifications: schedule.map(({ id, title, at }) => ({
      id,
      title: texts.title,
      body: title,
      channelId: CHANNEL_ID,
      schedule: { at, allowWhileIdle: true },
    })),
  })
}
