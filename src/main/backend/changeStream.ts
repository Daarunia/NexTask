import Logger from '../../core/logger.js'
import { CHANGE_EVENT, EVENTS_PATH } from '../../core/shared/api.constants.js'

/**
 * Changements des autres clients, reçus en direct par NexTask Client : une
 * requête `GET /events` gardée ouverte (cf. src/server/changes.ts), rouverte
 * d'elle-même quand elle se coupe. Sans Electron, pour être testé contre le
 * serveur autonome (cf. tests/unit/change-stream.spec.ts).
 */

/** Silence au-delà duquel le flux est tenu pour coupé (le serveur écrit toutes les 25 s). */
const IDLE_TIMEOUT_MS = 60_000

/** Attente avant de rouvrir le flux, doublée à chaque échec. */
const RETRY_MIN_MS = 1000
const RETRY_MAX_MS = 30_000

/** Flux à ouvrir et ses destinataires. */
export interface ChangeStreamOptions {
  /** Adresse du serveur. */
  url: string
  /** En-têtes de la requête (jeton, identifiant du client). */
  headers: Record<string, string>
  /** Un autre client a écrit. */
  onChange: () => void
  /** Flux rouvert après une coupure : des changements ont pu être manqués. */
  onReconnect: () => void
  /** Jeton refusé : le flux n'est pas rouvert. */
  onUnauthorized: () => void
  /** Première attente avant de rouvrir (réduite par les tests). */
  retryMinMs?: number
}

/**
 * Ouvre le flux des changements d'un serveur.
 *
 * @param options Serveur, en-têtes et destinataires
 * @returns Fonction qui ferme le flux
 */
export function openChangeStream({
  url,
  headers,
  onChange,
  onReconnect,
  onUnauthorized,
  retryMinMs = RETRY_MIN_MS,
}: ChangeStreamOptions): () => void {
  let closed = false
  let missed = false
  let delay = retryMinMs
  let abort = new AbortController()
  let wake: () => void = () => undefined

  /** Lit le flux jusqu'à sa coupure. Rend vrai si le jeton est refusé. */
  async function listen(): Promise<boolean> {
    abort = new AbortController()
    const { signal } = abort
    const idle = setTimeout(() => abort.abort(new Error('Flux silencieux')), IDLE_TIMEOUT_MS)
    try {
      const response = await fetch(`${url}${EVENTS_PATH}`, {
        headers: { ...headers, accept: 'text/event-stream' },
        signal,
      })
      if (response.status === 401) {
        await response.body?.cancel()
        return true
      }
      if (!response.ok || !response.body) {
        await response.body?.cancel()
        throw new Error(`HTTP ${response.status}`)
      }

      delay = retryMinMs
      if (missed) onReconnect()
      missed = false

      const decoder = new TextDecoder()
      let buffer = ''
      for await (const chunk of response.body) {
        idle.refresh()
        buffer += decoder.decode(chunk, { stream: true })
        // Messages séparés par une ligne vide, le dernier peut être incomplet
        const messages = buffer.split('\n\n')
        buffer = messages.pop() ?? ''
        if (!closed && messages.some((message) => message.startsWith(`event: ${CHANGE_EVENT}\n`))) onChange()
      }
      return false
    } finally {
      clearTimeout(idle)
    }
  }

  async function run(): Promise<void> {
    while (!closed) {
      try {
        if (await listen()) {
          if (!closed) onUnauthorized()
          return
        }
        if (!closed) Logger.info('[serveur] Flux des changements fermé par le serveur')
      } catch (error) {
        if (!closed) Logger.warn('[serveur] Flux des changements coupé :', error)
      }
      if (closed) return

      missed = true
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, delay)
        wake = () => {
          clearTimeout(timer)
          resolve()
        }
      })
      delay = Math.min(delay * 2, RETRY_MAX_MS)
    }
  }

  void run()

  return () => {
    closed = true
    abort.abort()
    wake()
  }
}
