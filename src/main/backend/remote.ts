import { randomUUID } from 'node:crypto'
import { ipcMain } from 'electron'
import { createServerSession } from '../../core/client/serverSession.js'
import { EDITION_CAPABILITIES } from '../../core/shared/edition.constants.js'
import { IS_TEST } from '../constants.js'
import { getLocale } from '../i18n.js'
import { apiFetch, type Backend, type DueReminder } from './backend.js'
import { forgetToken, initConnection, readConnection, saveConnection } from './connection.js'

/**
 * Backend de NexTask Client : un serveur NexTask (src/server) joint en HTTP,
 * avec le jeton enregistré à l'écran de connexion. Aucun import de core hors
 * de ses catalogues partagés : ni base, ni API dans ce build.
 *
 * Sans serveur joignable, l'app s'ouvre quand même : le renderer montre
 * l'écran de connexion (premier lancement, jeton refusé, version différente)
 * ou un bandeau « serveur injoignable » qui propose de réessayer.
 *
 * Connecté, l'app suit en direct les changements des autres clients
 * (cf. core/client/serverSession.ts) : la fenêtre principale relit alors ses données.
 */

let dataChanged: () => void = () => undefined
let reloadWindows: () => void = () => undefined

const session = createServerSession({
  clientId: randomUUID(),
  save: saveConnection,
  forgetToken,
  dataChanged: () => dataChanged(),
  reload: () => reloadWindows(),
})

const remoteBackend: Backend = {
  capabilities: EDITION_CAPABILITIES.client,

  async start(listeners) {
    dataChanged = listeners.dataChanged
    await initConnection()
    await session.open(await readConnection())
    // Toujours ouvert : sans serveur, le renderer montre l'écran de connexion
    return true
  },

  info: () => ({
    edition: 'client',
    capabilities: EDITION_CAPABILITIES.client,
    ...session.info(),
  }),

  headers: () => {
    const { authorization, extraHeaders } = session.info()
    return {
      ...extraHeaders,
      ...(authorization ? { authorization } : {}),
      // Textes produits par le serveur (motifs d'import, colonnes) dans la langue de l'interface
      'accept-language': getLocale(),
    }
  },

  // Sauvegardes, purge et récurrences tournent sur le serveur
  startBackground: () => undefined,
  stopBackground: () => undefined,
  beforeReminders: async () => undefined,

  async claimReminders(now): Promise<DueReminder[]> {
    if (session.info().status !== 'connected') return []
    const response = await apiFetch('/reminders/claim', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      // Horodatage suivi par le serveur en mode test seulement
      body: JSON.stringify(IS_TEST ? { now: now.toISOString() } : {}),
    })
    if (response.status === 401) session.markUnauthorized()
    if (!response.ok) throw new Error(`Rappels non réclamés (HTTP ${response.status})`)
    const claimed = (await response.json()) as (Omit<DueReminder, 'notifiedAt'> & { notifiedAt: string })[]
    return claimed.map((reminder) => ({ ...reminder, notifiedAt: new Date(reminder.notifiedAt) }))
  },

  async snoozeReminders(notifiedAt, remindAt) {
    const response = await apiFetch('/reminders/snooze', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ notifiedAt: notifiedAt.toISOString(), remindAt: remindAt.toISOString() }),
    })
    if (response.status === 401) session.markUnauthorized()
    if (!response.ok) throw new Error(`Rappel non reporté (HTTP ${response.status})`)
    return ((await response.json()) as { count: number }).count
  },

  registerIpc(reload) {
    reloadWindows = reload

    // Nouvel essai demandé par le bandeau ou l'écran de connexion
    ipcMain.handle('server:check', () => session.check())

    // Connexion depuis l'écran de connexion ou les Paramètres : les fenêtres
    // rechargent tout depuis le nouveau serveur
    ipcMain.handle('server:connect', (_event, url: unknown, token: unknown) => session.connect(url, token))

    // Déconnexion : jeton oublié, adresse gardée pour la reconnexion
    ipcMain.handle('server:disconnect', () => session.disconnect())
  },

  // Pas d'API sur la machine : les assistants passeraient par le serveur
  mcp: null,

  testHooks: {},
}

export default remoteBackend
