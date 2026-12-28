import { describe, expect, test } from 'vitest'
import {
  buildReminderToastXml,
  escapeXml,
  parseSnoozeArguments,
  SNOOZE_DELAYS,
  snoozeArguments,
  snoozeDate,
  type ReminderToast,
} from '../../src/main/scheduler/notificationSnooze.helper'

/**
 * Report d'un rappel depuis la notification : dates, arguments des boutons et
 * XML du toast Windows. Fuseau Europe/Paris (cf. vitest.config.ts).
 */

const NOTIFIED_AT = new Date(2026, 5, 10, 14, 30, 12, 345)

describe('snoozeDate', () => {
  test('dans 10 minutes et dans 1 heure, depuis le clic', () => {
    expect(snoozeDate('tenMinutes', new Date(2026, 5, 10, 23, 55))).toEqual(new Date(2026, 5, 11, 0, 5))
    expect(snoozeDate('oneHour', new Date(2026, 5, 10, 14, 30))).toEqual(new Date(2026, 5, 10, 15, 30))
  })

  test('demain à 9 h, quelle que soit l’heure du clic', () => {
    expect(snoozeDate('tomorrow', new Date(2026, 5, 10, 0, 5))).toEqual(new Date(2026, 5, 11, 9))
    expect(snoozeDate('tomorrow', new Date(2026, 5, 10, 23, 59, 59))).toEqual(new Date(2026, 5, 11, 9))
    expect(snoozeDate('tomorrow', new Date(2026, 11, 31, 18))).toEqual(new Date(2027, 0, 1, 9))
  })

  test('9 h locales aussi la veille d’un changement d’heure', () => {
    // Passage à l'heure d'été le 29 mars 2026, à l'heure d'hiver le 25 octobre
    expect(snoozeDate('tomorrow', new Date(2026, 2, 28, 12)).toISOString()).toBe('2026-03-29T07:00:00.000Z')
    expect(snoozeDate('tomorrow', new Date(2026, 9, 24, 12)).toISOString()).toBe('2026-10-25T08:00:00.000Z')
  })
})

describe('arguments d’activation', () => {
  test.each(SNOOZE_DELAYS)('aller-retour de %s', (delay) => {
    expect(parseSnoozeArguments(snoozeArguments(delay, NOTIFIED_AT))).toEqual({ delay, notifiedAt: NOTIFIED_AT })
  })

  test('format attendu par Electron : type, index du bouton et identifiant de la notification', () => {
    const ms = NOTIFIED_AT.getTime()
    expect(snoozeArguments('oneHour', NOTIFIED_AT)).toBe(
      `type=action&action=1&tag=reminder-${ms}&snooze=oneHour&notified=${ms}`,
    )
  })

  test.each([
    ['clic simple', ''],
    ['bouton Fermer', 'dismiss'],
    ['autre type', 'type=click&snooze=oneHour&notified=1000'],
    ['report inconnu', 'type=action&snooze=nextYear&notified=1000'],
    ['sans rappel', 'type=action&snooze=oneHour'],
    ['rappel illisible', 'type=action&snooze=oneHour&notified=-12a'],
    ['rappel hors limites', 'type=action&snooze=oneHour&notified=9999999999999999'],
  ])('ignorés : %s', (_name, raw) => {
    expect(parseSnoozeArguments(raw)).toBeNull()
  })
})

test('escapeXml échappe le texte et retire les caractères de contrôle', () => {
  expect(escapeXml('a < b & "c" > d')).toBe('a &lt; b &amp; &quot;c&quot; &gt; d')
  expect(escapeXml('un\u0000\u000b\u001b\nde\tux')).toBe('un\nde\tux')
})

describe('buildReminderToastXml', () => {
  const toast: ReminderToast = {
    title: 'Tâches à démarrer (1)',
    body: '• Pain & <beurre>',
    icon: String.raw`C:\Apps & co\icon.png`,
    notifiedAt: NOTIFIED_AT,
    persistent: true,
    snoozeLabels: { tenMinutes: '+10 min', oneHour: '+1 h', tomorrow: 'Demain' },
    dismissLabel: 'Fermer',
  }
  const actions = (xml: string) => [...xml.matchAll(/<action .*content="([^"]*)"\/>/g)].map((match) => match[1])

  test('persistant : scénario « reminder », reports puis Fermer', () => {
    const xml = buildReminderToastXml(toast)
    expect(xml).toContain('<toast scenario="reminder">')
    expect(actions(xml)).toEqual(['+10 min', '+1 h', 'Demain', 'Fermer'])
    expect(xml).toContain('activationType="system" arguments="dismiss"')
  })

  test('temporaire : mêmes reports, sans scénario ni Fermer', () => {
    const xml = buildReminderToastXml({ ...toast, persistent: false })
    expect(xml).toContain('<toast>')
    expect(actions(xml)).toEqual(['+10 min', '+1 h', 'Demain'])
  })

  test('textes, icône et arguments échappés', () => {
    const xml = buildReminderToastXml(toast)
    expect(xml).toContain('<text>• Pain &amp; &lt;beurre&gt;</text>')
    expect(xml).toContain('src="file:///C:/Apps &amp; co/icon.png"')
    expect(xml).toContain(`arguments="${snoozeArguments('tomorrow', NOTIFIED_AT).replaceAll('&', '&amp;')}"`)
    expect(buildReminderToastXml({ ...toast, icon: '' })).not.toContain('<image')
  })
})
