import { randomUUID } from 'node:crypto'
import { ipcMain } from 'electron'
import Logger from 'electron-log'
import { CLIENT_ID_HEADER } from '../../core/shared/api.constants.js'
import {
  EDITION_CAPABILITIES,
  type ServerConnectResult,
  type ServerStatus,
} from '../../core/shared/edition.constants.js'
import { normalizeServerUrl } from '../../core/shared/server.helper.js'
import { IS_TEST } from '../constants.js'
import { getLocale } from '../i18n.js'
import { apiFetch, type Backend, type DueReminder } from './backend.js'
import { openChangeStream } from '../../core/client/changeStream.js'
import { forgetToken, initConnection, readConnection, saveConnection, type Connection } from './connection.js'
import { checkServer } from '../../core/client/serverCheck.js'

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
 * (cf. core/client/changeStream.ts) : la fenêtre principale relit alors ses données.
 */

let connection: Connection = { url: null, token: null }
let status: ServerStatus = 'missing'

// Identifie cette app sur ses requêtes, le temps du lancement : le serveur ne lui
// renvoie pas ses propres changements
const clientHeaders = { [CLIENT_ID_HEADER]: randomUUID() }

let dataChanged: () => void = () => undefined
let reloadWindows: () => void = () => undefined

// Ferme le flux des changements en cours, null sans flux
let closeStream: (() => void) | null = null

/** En-tête Authorization d'un jeton. */
function bearer(token: string): string {
  return `Bearer ${token}`
}

/** Vérifie le serveur enregistré et met l'état à jour. */
async function refreshStatus(): Promise<ServerStatus> {
  const { url, token } = connection
  if (!url || !token) status = 'missing'
  else if (!normalizeServerUrl(url)) status = 'invalid'
  else status = await checkServer(url, token)
  Logger.info(`[serveur] ${url ?? 'aucun serveur'} : ${status}`)
  return status
}

/** Ferme le flux des changements (déconnexion, autre serveur). */
function stopFollowing(): void {
  closeStream?.()
  closeStream = null
}

/** Suit les changements des autres clients, une fois connecté et si ce n'est déjà fait. */
function followChanges(): void {
  const { url, token } = connection
  if (status !== 'connected' || !url || !token || closeStream) return

  closeStream = openChangeStream({
    url,
    headers: { ...clientHeaders, authorization: bearer(token) },
    onChange: dataChanged,
    onReconnect: () => void afterReconnect(),
    onUnauthorized: () => {
      status = 'unauthorized'
      Logger.warn('[serveur] Jeton refusé par le flux des changements')
      stopFollowing()
      reloadWindows()
    },
  })
}

/**
 * Serveur revenu après une coupure : données relues, ou écran de connexion s'il
 * a changé de version de l'API entre-temps.
 */
async function afterReconnect(): Promise<void> {
  const after = await refreshStatus()
  if (after === 'connected' || after === 'unreachable') {
    // Le flux vient de s'ouvrir : le serveur répond, malgré une vérification perdue
    status = 'connected'
    dataChanged()
    return
  }
  stopFollowing()
  reloadWindows()
}

/**
 * Teste un serveur saisi à l'écran de connexion, et l'enregistre s'il répond.
 *
 * @param input Adresse saisie
 * @param token Jeton saisi
 */
async function connect(input: unknown, token: unknown): Promise<ServerConnectResult> {
  const url = typeof input === 'string' ? normalizeServerUrl(input) : null
  if (!url) return { status: 'invalid', url: String(input ?? '') }
  const trimmed = typeof token === 'string' ? token.trim() : ''
  if (!trimmed) return { status: 'unauthorized', url }

  const result = await checkServer(url, trimmed)
  if (result === 'connected') {
    saveConnection({ url, token: trimmed })
    connection = { url, token: trimmed }
    status = result
    stopFollowing()
    followChanges()
    Logger.info(`[serveur] Connecté à ${url}`)
  }
  return { status: result, url }
}

const remoteBackend: Backend = {
  capabilities: EDITION_CAPABILITIES.client,

  async start(listeners) {
    dataChanged = listeners.dataChanged
    initConnection()
    connection = readConnection()
    await refreshStatus()
    followChanges()
    // Toujours ouvert : sans serveur, le renderer montre l'écran de connexion
    return true
  },

  info: () => ({
    edition: 'client',
    url: connection.url ?? '',
    authorization: connection.token ? bearer(connection.token) : null,
    extraHeaders: clientHeaders,
    capabilities: EDITION_CAPABILITIES.client,
    status,
  }),

  headers: () => ({
    ...clientHeaders,
    ...(connection.token ? { authorization: bearer(connection.token) } : {}),
    // Textes produits par le serveur (motifs d'import, colonnes) dans la langue de l'interface
    'accept-language': getLocale(),
  }),

  // Sauvegardes, purge et récurrences tournent sur le serveur
  startBackground: () => undefined,
  stopBackground: () => undefined,
  beforeReminders: async () => undefined,

  async claimReminders(now): Promise<DueReminder[]> {
    if (status !== 'connected') return []
    const response = await apiFetch('/reminders/claim', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      // Horodatage suivi par le serveur en mode test seulement
      body: JSON.stringify(IS_TEST ? { now: now.toISOString() } : {}),
    })
    if (response.status === 401) status = 'unauthorized'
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
    if (response.status === 401) status = 'unauthorized'
    if (!response.ok) throw new Error(`Rappel non reporté (HTTP ${response.status})`)
    return ((await response.json()) as { count: number }).count
  },

  registerIpc(reload) {
    reloadWindows = reload

    // Nouvel essai demandé par le bandeau ou l'écran de connexion
    ipcMain.handle('server:check', async () => {
      const before = status
      const after = await refreshStatus()
      followChanges()
      // Serveur revenu : les fenêtres rechargent leurs données
      if (before !== 'connected' && after === 'connected') reloadWindows()
      return after
    })

    // Connexion depuis l'écran de connexion ou les Paramètres : les fenêtres
    // rechargent tout depuis le nouveau serveur
    ipcMain.handle('server:connect', async (_event, url: unknown, token: unknown) => {
      const result = await connect(url, token)
      if (result.status === 'connected') reloadWindows()
      return result
    })

    // Déconnexion : jeton oublié, adresse gardée pour la reconnexion
    ipcMain.handle('server:disconnect', () => {
      forgetToken()
      stopFollowing()
      connection = { url: connection.url, token: null }
      status = 'missing'
      Logger.info('[serveur] Déconnecté')
      reloadWindows()
    })
  },

  // Pas d'API sur la machine : les assistants passeraient par le serveur
  mcp: null,

  testHooks: {},
}

export default remoteBackend
