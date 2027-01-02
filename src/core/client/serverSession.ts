import Logger from '../logger.js'
import { CLIENT_ID_HEADER } from '../shared/api.constants.js'
import type { ServerConnectResult, ServerStatus } from '../shared/edition.constants.js'
import { normalizeServerUrl } from '../shared/server.helper.js'
import { openChangeStream } from './changeStream.js'
import { checkServer } from './serverCheck.js'

/**
 * Connexion d'un client à son serveur : état, vérification, suivi en direct des
 * autres clients, connexion et déconnexion. Commune à NexTask Client (main
 * d'Electron) et à l'app Android (webview), qui fournissent l'enregistrement de
 * l'adresse et du jeton et le rechargement de l'interface.
 */

/** Serveur enregistré. */
export interface Connection {
  url: string | null // adresse normalisée, null avant la première connexion
  token: string | null // jeton en clair, null s'il n'est pas (ou plus) enregistré
}

/** Ce que la session attend de l'app. */
export interface SessionHost {
  /** Identifie l'app sur ses requêtes, le temps du lancement : ses propres changements ne lui reviennent pas. */
  clientId: string
  /** Refuse une adresse en http (l'app Android ne peut pas la joindre). */
  httpsOnly?: boolean
  /** Enregistre le serveur qui vient d'accepter la connexion. */
  save: (connection: { url: string; token: string }) => void | Promise<void>
  /** Oublie le jeton, l'adresse restant enregistrée. */
  forgetToken: () => void | Promise<void>
  /** Des données ont changé ailleurs, à relire. */
  dataChanged: () => void
  /** La connexion a changé : l'interface est à recharger en entier. */
  reload: () => void
}

/** Session ouverte sur un serveur. */
export type ServerSession = ReturnType<typeof createServerSession>

/**
 * Crée la session d'une app, sans serveur tant que `open` n'est pas appelé.
 *
 * @param host Enregistrement et rechargement propres à l'app
 */
export function createServerSession(host: SessionHost) {
  const clientHeaders = { [CLIENT_ID_HEADER]: host.clientId }
  let connection: Connection = { url: null, token: null }
  let status: ServerStatus = 'missing'

  // Ferme le flux des changements en cours, null sans flux
  let closeStream: (() => void) | null = null

  /** Motif de refus d'une adresse avant tout appel, null si elle peut être jointe. */
  function refusal(url: string): ServerStatus | null {
    return host.httpsOnly && !url.startsWith('https:') ? 'insecure' : null
  }

  /** Vérifie le serveur enregistré et met l'état à jour. */
  async function refreshStatus(): Promise<ServerStatus> {
    const { url, token } = connection
    if (!url || !token) status = 'missing'
    else if (!normalizeServerUrl(url)) status = 'invalid'
    else status = refusal(url) ?? (await checkServer(url, token))
    Logger.info(`[serveur] ${url ?? 'aucun serveur'} : ${status}`)
    return status
  }

  /** Ferme le flux des changements (déconnexion, autre serveur, app en arrière-plan). */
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
      headers: { ...clientHeaders, authorization: `Bearer ${token}` },
      onChange: host.dataChanged,
      onReconnect: () => void afterReconnect(),
      onUnauthorized: () => {
        status = 'unauthorized'
        Logger.warn('[serveur] Jeton refusé par le flux des changements')
        stopFollowing()
        host.reload()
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
      host.dataChanged()
      return
    }
    stopFollowing()
    host.reload()
  }

  return {
    /**
     * Reprend le serveur enregistré au lancement.
     *
     * @param saved Adresse et jeton enregistrés
     */
    async open(saved: Connection): Promise<ServerStatus> {
      connection = saved
      await refreshStatus()
      followChanges()
      return status
    },

    /** Adresse, vide sans serveur, en-tête Authorization, null sans jeton, et état. */
    info: () => ({
      url: connection.url ?? '',
      authorization: connection.token ? `Bearer ${connection.token}` : null,
      extraHeaders: clientHeaders,
      status,
    }),

    /** Nouvel essai ; l'interface se recharge si le serveur est revenu. */
    async check(): Promise<ServerStatus> {
      const before = status
      const after = await refreshStatus()
      followChanges()
      if (before !== 'connected' && after === 'connected') host.reload()
      return after
    },

    /**
     * Teste un serveur saisi à l'écran de connexion. S'il répond, l'enregistre et
     * recharge l'interface.
     *
     * @param input Adresse saisie
     * @param token Jeton saisi
     */
    async connect(input: unknown, token: unknown): Promise<ServerConnectResult> {
      const url = typeof input === 'string' ? normalizeServerUrl(input) : null
      if (!url) return { status: 'invalid', url: typeof input === 'string' ? input : '' }
      const refused = refusal(url)
      if (refused) return { status: refused, url }
      const trimmed = typeof token === 'string' ? token.trim() : ''
      if (!trimmed) return { status: 'unauthorized', url }

      const result = await checkServer(url, trimmed)
      if (result === 'connected') {
        await host.save({ url, token: trimmed })
        connection = { url, token: trimmed }
        status = result
        stopFollowing()
        followChanges()
        Logger.info(`[serveur] Connecté à ${url}`)
        host.reload()
      }
      return { status: result, url }
    },

    /** Déconnexion : jeton oublié, adresse gardée pour la reconnexion. */
    async disconnect(): Promise<void> {
      await host.forgetToken()
      stopFollowing()
      connection = { url: connection.url, token: null }
      status = 'missing'
      Logger.info('[serveur] Déconnecté')
      host.reload()
    },

    /** Jeton refusé par une requête de l'app. */
    markUnauthorized(): void {
      status = 'unauthorized'
    },

    /** App en arrière-plan : flux fermé, le système le couperait sans prévenir. */
    pause: stopFollowing,

    /** App revenue au premier plan : flux rouvert, et données relues, des changements ayant pu être manqués. */
    resume(): void {
      if (status !== 'connected') return
      stopFollowing()
      followChanges()
      host.dataChanged()
    },
  }
}
