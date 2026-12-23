import { Cron } from 'croner'
import { Notification } from 'electron'
import Logger from 'electron-log'
import { prisma } from '../../core/server/prismaClient.js'
import { IS_TEST, staticAsset } from '../constants.js'
import { settingsStore } from '../stores/settings.js'
import type { NotificationStyle } from '../../core/shared/settings.constants.js'
import { runRecurrenceGeneration } from '../../core/scheduler/recurrenceGeneration.js'
import { t, tn } from '../i18n.js'
import {
  buildReminderToastXml,
  parseSnoozeArguments,
  reminderNotificationId,
  SNOOZE_DELAYS,
  snoozeDate,
  type SnoozeDelay,
} from './notificationSnooze.helper.js'

/**
 * Planificateur de notifications.
 *
 * Un tick toutes les minutes détecte les tâches dont la `startDate` est dépassée
 * et qui n'ont pas encore été notifiées (`notifiedAt` nul), puis déclenche une
 * unique notification OS regroupant toutes ces tâches. Le champ `notifiedAt` est
 * ensuite renseigné pour éviter de re-notifier en boucle.
 *
 * Rappels désactivés dans les paramètres : les tâches échues sont marquées sans
 * notification, pour ne pas toutes ressortir d'un coup à la réactivation.
 *
 * Un clic sur la notification ramène la fenêtre principale, et ouvre la tâche
 * si elle est seule annoncée (cf. onNotificationClicked).
 *
 * Ses boutons reportent le rappel de toutes les tâches annoncées : la date du
 * report est gardée dans `remindAt`, sans toucher à `startDate`. Une fois
 * atteinte, la tâche est annoncée de nouveau et `remindAt` vidé.
 *
 * Chaque tick commence par générer les occurrences des séries récurrentes
 * (cf. recurrenceGeneration), rappelées dans la foulée. La génération a aussi
 * un passage au démarrage du planificateur.
 */

let job: Cron | null = null

// Nombre max de titres listés dans le corps de la notification (l'OS tronque
// les corps trop longs). Le compteur du titre reflète toujours le total réel.
const CAP = 10

// Marque affichée dans la notification OS.
const ICON = staticAsset('icon-256.png')

// Notifications affichées, gardées jusqu'à leur clic ou leur fermeture : sans
// référence, Electron peut les libérer et leurs événements sont perdus
const shownNotifications = new Set<Notification>()

// Destinataire des clics sur une notification (ids des tâches annoncées), branché par main.ts
let clickListener: ((taskIds: number[]) => void) | null = null

/**
 * Branche le destinataire des clics sur une notification.
 *
 * @param listener Reçoit les ids des tâches annoncées par la notification cliquée
 */
export function onNotificationClicked(listener: (taskIds: number[]) => void): void {
  clickListener = listener
}

/**
 * Clic sur une notification : transmis au destinataire branché par main.ts.
 * Exporté pour les tests, qui ne peuvent pas cliquer une notification OS
 * (cf. /test/click-notification).
 *
 * @param taskIds Ids des tâches annoncées par la notification
 */
export function handleNotificationClick(taskIds: number[]): void {
  Logger.info(`[scheduler] Notification cliquée (${taskIds.length} tâche(s))`)
  clickListener?.(taskIds)
}

/**
 * Reporte le rappel des tâches annoncées par une notification, désignées par
 * l'horodatage de ce rappel. Celles archivées, sans date ou annoncées de
 * nouveau depuis sont ignorées, comme une copie, créée après le rappel dont
 * elle reprend la date.
 *
 * @param delay Report choisi
 * @param notifiedAt Horodatage du rappel (`notifiedAt` des tâches annoncées)
 * @param now Moment du clic
 * @returns Nombre de tâches reportées
 */
async function snoozeReminders(delay: SnoozeDelay, notifiedAt: Date, now: Date): Promise<number> {
  const remindAt = snoozeDate(delay, now)
  const { count } = await prisma.task.updateMany({
    where: { notifiedAt, createdAt: { lte: notifiedAt }, startDate: { not: null }, isHistorized: false },
    data: { remindAt },
  })
  Logger.info(`[scheduler] Rappel de ${count} tâche(s) reporté au ${remindAt.toISOString()}`)
  return count
}

/**
 * Activation d'un toast Windows : reporte le rappel si elle vient d'un bouton
 * de report. Exporté pour les tests, qui ne peuvent pas cliquer une
 * notification OS (cf. /test/snooze-notification).
 *
 * @param args Arguments d'activation (cf. snoozeArguments)
 * @param now Moment du clic
 * @returns Nombre de tâches reportées
 */
export async function handleNotificationActivation(args: string, now: Date = new Date()): Promise<number> {
  const request = parseSnoozeArguments(args)
  return request ? snoozeReminders(request.delay, request.notifiedAt, now) : 0
}

/**
 * Suit les boutons des toasts Windows, y compris ceux envoyés avant un
 * redémarrage de l'app et restés dans le Centre de notifications. À appeler
 * une fois la base prête : Electron transmet aussitôt une activation qui
 * aurait lancé l'app. Les clics simples n'y sont pas traités, ils passent par
 * l'événement `click` de la notification.
 */
export function setupNotificationActions(): void {
  if (IS_TEST || process.platform !== 'win32') return

  Notification.handleActivation(({ arguments: args }) => {
    handleNotificationActivation(args).catch((err) => Logger.error('[scheduler] Échec du report du rappel :', err))
  })
}

/**
 * Affiche une unique notification OS regroupant toutes les tâches échues.
 *
 * @param tasks Tâches échues à annoncer
 * @param title Titre de la notification, dans la langue de l'interface
 * @param style Style choisi dans les paramètres (seul Windows en tient compte)
 * @param now Horodatage du rappel, qui désigne ses tâches à un report
 */
function notify(tasks: { id: number; title: string }[], title: string, style: NotificationStyle, now: Date): void {
  const lines = tasks.slice(0, CAP).map((t) => `• ${t.title}`)
  if (tasks.length > CAP) {
    lines.push(tn('notifications.more', tasks.length - CAP))
  }

  const body = lines.join('\n')

  const snoozeLabels: Record<SnoozeDelay, string> = {
    tenMinutes: t('notifications.snooze.tenMinutes'),
    oneHour: t('notifications.snooze.oneHour'),
    tomorrow: t('notifications.snooze.tomorrow'),
  }

  // Boutons natifs sur macOS et Linux, ignorés par les environnements qui n'en
  // affichent pas. Windows prend ceux du XML ci-dessous.
  const notification = new Notification({
    id: reminderNotificationId(now),
    title,
    body,
    icon: ICON,
    actions: SNOOZE_DELAYS.map((delay) => ({ type: 'button', text: snoozeLabels[delay] })),
  })

  // Sur Windows, le toast est décrit en XML dans les deux styles : ses boutons
  // portent ainsi le rappel à reporter, et marchent encore après un redémarrage.
  // Style « reminder » : il reste affiché à l'écran tant que l'utilisateur ne
  // l'a pas fermé ou n'a pas cliqué dessus. Style « default » : il disparaît
  // après quelques secondes, et reste dans le Centre de notifications.
  if (process.platform === 'win32') {
    notification.toastXml = buildReminderToastXml({
      title,
      body,
      icon: ICON ?? '',
      notifiedAt: now,
      persistent: style === 'reminder',
      snoozeLabels,
      dismissLabel: t('notifications.dismiss'),
    })
  }

  // En mode test on ne fait pas surgir de vraie notification OS (le passage est
  // déclenché manuellement via /test/run-notifications).
  if (IS_TEST) return

  // Un clic ouvre l'app (et la tâche si elle est seule), cf. main.ts
  const taskIds = tasks.map((t) => t.id)
  const release = () => shownNotifications.delete(notification)
  notification.on('click', () => {
    release()
    handleNotificationClick(taskIds)
  })
  notification.on('close', release)
  notification.on('failed', (_event, error) => {
    Logger.error('[scheduler] Notification non affichée :', error)
    release()
  })
  notification.on('action', ({ actionIndex }) => {
    release()
    // Sous Windows, le report est déjà traité par setupNotificationActions
    const delay = SNOOZE_DELAYS[actionIndex]
    if (process.platform === 'win32' || !delay) return
    snoozeReminders(delay, now, new Date()).catch((err) => Logger.error('[scheduler] Échec du report du rappel :', err))
  })

  shownNotifications.add(notification)
  notification.show()
}

/** Résultat d'un passage du planificateur. */
export interface NotificationCheckResult {
  count: number // tâches échues marquées comme notifiées
  shown: boolean // une notification OS a été envoyée
  style: NotificationStyle | null // style de la notification envoyée, null sans envoi
  title: string | null // titre de la notification envoyée, null sans envoi
}

/**
 * Coeur métier : sélectionne les tâches échues non notifiées et celles dont le
 * rappel reporté est atteint, envoie la notification (si les rappels sont
 * activés) puis les marque comme notifiées, sans report en attente. Extrait pour être testable.
 *
 * @param now Horodatage de référence (injectable pour les tests)
 * @returns Nombre de tâches traitées, envoi ou non de la notification, son style et son titre
 */
export async function runNotificationCheck(now: Date = new Date()): Promise<NotificationCheckResult> {
  const dueTasks = await prisma.task.findMany({
    where: {
      isHistorized: false,
      // `lte` exclut déjà les valeurs nulles en Prisma
      OR: [{ startDate: { lte: now }, notifiedAt: null }, { remindAt: { lte: now } }],
    },
    select: { id: true, title: true },
  })

  if (dueTasks.length === 0) return { count: 0, shown: false, style: null, title: null }

  let style: NotificationStyle | null = null
  let title: string | null = null
  if (!settingsStore.get('notificationsEnabled')) {
    Logger.info('[scheduler] Rappels désactivés, marquage sans affichage')
  } else if (Notification.isSupported()) {
    style = settingsStore.get('notificationStyle')
    title = tn('notifications.title', dueTasks.length)
    notify(dueTasks, title, style, now)
  } else {
    Logger.warn('[scheduler] Notifications OS non supportées, marquage sans affichage')
  }

  await prisma.task.updateMany({
    where: { id: { in: dueTasks.map((t) => t.id) } },
    data: { notifiedAt: now, remindAt: null },
  })

  Logger.info(`[scheduler] ${dueTasks.length} tâche(s) notifiée(s)`)
  return { count: dueTasks.length, shown: style !== null, style, title }
}

/**
 * Génère les occurrences des séries récurrentes échues. Un échec est
 * journalisé sans empêcher la suite du tick.
 */
async function generateRecurrences(): Promise<void> {
  try {
    await runRecurrenceGeneration()
  } catch (err) {
    Logger.error('[scheduler] Échec de la génération des tâches récurrentes :', err)
  }
}

/**
 * Démarre le planificateur (un tick toutes les minutes), avec un premier
 * passage immédiat de la génération des tâches récurrentes. Idempotent : un
 * éventuel job précédent est arrêté avant d'en créer un nouveau.
 */
export function startNotificationScheduler(): void {
  stopNotificationScheduler()

  // Occurrences échues pendant que l'app était fermée
  void generateRecurrences()

  // `protect: true` empêche deux ticks de se chevaucher si l'un est lent.
  // Génération d'abord : ses occurrences échues sont rappelées dans le même tick.
  job = new Cron('* * * * *', { protect: true }, async () => {
    await generateRecurrences()
    await runNotificationCheck().catch((err) => Logger.error('[scheduler] Échec du tick de notification :', err))
  })

  Logger.info('[scheduler] démarré — tick toutes les minutes')
}

/**
 * Arrête le planificateur (idempotent).
 */
export function stopNotificationScheduler(): void {
  job?.stop()
  job = null
}
