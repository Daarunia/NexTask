/**
 * Report d'un rappel depuis la notification OS : dates, arguments des boutons
 * et XML du toast Windows. Sans Electron, pour être testé hors de l'app (cf.
 * notificationScheduler, qui affiche la notification et enregistre le report).
 */

/** Reports proposés, dans l'ordre des boutons (leur index désigne le report choisi). */
export const SNOOZE_DELAYS = ['tenMinutes', 'oneHour', 'tomorrow'] as const

export type SnoozeDelay = (typeof SNOOZE_DELAYS)[number]

/** Heure locale du rappel reporté à demain. */
const TOMORROW_HOUR = 9

const MINUTE_MS = 60_000

/**
 * Date du prochain rappel, comptée depuis le clic sur le bouton.
 *
 * @param delay Report choisi
 * @param now Moment du clic
 */
export function snoozeDate(delay: SnoozeDelay, now: Date): Date {
  switch (delay) {
    case 'tenMinutes':
      return new Date(now.getTime() + 10 * MINUTE_MS)
    case 'oneHour':
      return new Date(now.getTime() + 60 * MINUTE_MS)
    case 'tomorrow':
      // Par les champs locaux : 9 h reste 9 h un jour de changement d'heure
      return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, TOMORROW_HOUR)
  }
}

/**
 * Identifiant de la notification d'un passage du planificateur.
 *
 * @param notifiedAt Horodatage du passage
 */
export function reminderNotificationId(notifiedAt: Date): string {
  return `reminder-${notifiedAt.getTime()}`
}

/**
 * Arguments d'un bouton de report, renvoyés par Windows à son clic, même si
 * l'app a redémarré depuis l'envoi du toast.
 *
 * `type=action`, `action` et `tag` sont lus par Electron : sans eux, il traite
 * le bouton comme un clic sur la notification. Les tâches sont désignées par
 * l'horodatage de leur rappel (`notifiedAt`, commun à toutes celles du toast)
 * plutôt que par leurs ids, la taille d'un toast étant limitée à 5 Ko.
 *
 * @param delay Report du bouton
 * @param notifiedAt Horodatage du rappel
 */
export function snoozeArguments(delay: SnoozeDelay, notifiedAt: Date): string {
  return [
    'type=action',
    `action=${SNOOZE_DELAYS.indexOf(delay)}`,
    `tag=${reminderNotificationId(notifiedAt)}`,
    `snooze=${delay}`,
    `notified=${notifiedAt.getTime()}`,
  ].join('&')
}

/** Report demandé par un bouton. */
export interface SnoozeRequest {
  delay: SnoozeDelay
  notifiedAt: Date // rappel reporté, commun aux tâches annoncées
}

/**
 * Lit les arguments d'activation d'un toast.
 *
 * @param raw Arguments transmis par Windows
 * @returns Report demandé, null pour toute autre activation (clic sur le toast, arguments inconnus)
 */
export function parseSnoozeArguments(raw: string): SnoozeRequest | null {
  const params = new URLSearchParams(raw)
  const delay = SNOOZE_DELAYS.find((candidate) => candidate === params.get('snooze'))
  const notified = params.get('notified') ?? ''
  if (params.get('type') !== 'action' || !delay || !/^\d{1,15}$/.test(notified)) return null
  return { delay, notifiedAt: new Date(Number(notified)) }
}

/**
 * Échappe un texte pour le XML du toast (contenu comme attribut), sans les
 * caractères de contrôle, interdits en XML : un seul empêcherait l'affichage.
 *
 * @param text Texte à insérer
 */
export function escapeXml(text: string): string {
  return text
    .replaceAll(/[^\P{Cc}\t\n\r]/gu, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

/** Contenu du toast Windows d'un rappel. */
export interface ReminderToast {
  title: string
  body: string
  icon: string // chemin de l'icône, vide sans icône
  notifiedAt: Date
  persistent: boolean // reste à l'écran jusqu'à une action, avec un bouton pour le fermer
  snoozeLabels: Record<SnoozeDelay, string>
  dismissLabel: string
}

/**
 * XML du toast Windows d'un rappel, avec ses boutons de report. Persistant, il
 * prend le scénario « reminder », qui le garde à l'écran, et un bouton « Fermer ».
 *
 * @param toast Contenu du toast
 */
export function buildReminderToastXml(toast: ReminderToast): string {
  const crop = toast.persistent ? 'circle' : 'none'
  const src = escapeXml(`file:///${toast.icon.replaceAll('\\', '/')}`)
  const image = toast.icon ? `<image placement="appLogoOverride" hint-crop="${crop}" src="${src}"/>` : ''

  const actions = SNOOZE_DELAYS.map((delay) => {
    const args = escapeXml(snoozeArguments(delay, toast.notifiedAt))
    return `<action activationType="foreground" arguments="${args}" content="${escapeXml(toast.snoozeLabels[delay])}"/>`
  })
  if (toast.persistent) {
    actions.push(`<action activationType="system" arguments="dismiss" content="${escapeXml(toast.dismissLabel)}"/>`)
  }

  return `
    <toast${toast.persistent ? ' scenario="reminder"' : ''}>
      <visual>
        <binding template="ToastGeneric">
          <text>${escapeXml(toast.title)}</text>
          <text>${escapeXml(toast.body)}</text>
          ${image}
        </binding>
      </visual>
      <actions>
        ${actions.join('\n        ')}
      </actions>
    </toast>
  `
}
