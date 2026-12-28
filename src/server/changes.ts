import { PassThrough } from 'node:stream'
import type { FastifyInstance, FastifyPluginAsync } from 'fastify'
import { CHANGE_EVENT, CLIENT_ID_HEADER, EVENTS_PATH } from '../core/shared/api.constants.js'
import { MCP_PATH } from '../core/shared/mcp.constants.js'

/**
 * Changements diffusés en direct aux clients du serveur autonome : chacun garde
 * une requête `GET /events` ouverte (Server-Sent Events), avertie dès qu'un
 * autre a écrit. L'événement ne dit pas quoi : le client relit ses données,
 * comme il le fait après les écritures d'un assistant IA.
 *
 * Un client s'identifie par l'en-tête CLIENT_ID_HEADER sur ses écritures et sur
 * son flux : ses propres changements ne lui reviennent pas.
 */

/** Intervalle des lignes vides de sens qui gardent le flux ouvert à travers un proxy. */
export const HEARTBEAT_MS = 25_000

const CHANGE_MESSAGE = `event: ${CHANGE_EVENT}\ndata: {}\n\n`
const HEARTBEAT_MESSAGE = ': ping\n\n'

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

// Requêtes POST qui ne changent rien à l'affichage : rappels réclamés chaque
// minute par chaque client, contrôle d'un import, enveloppe des appels MCP
// (dont chaque écriture passe par sa propre route)
const SILENT_ROUTES = new Set(['/reminders/claim', '/data/import/check', MCP_PATH])

/** Diffusion des changements d'un serveur. */
export interface ChangeFeed {
  /** Suit les écritures de toutes les routes, à brancher sur l'instance racine avant elles. */
  watch: (fastify: FastifyInstance) => void
  /** Route `GET /events`. */
  routes: FastifyPluginAsync
  /**
   * Avertit les clients d'un changement.
   *
   * @param clientId Client à l'origine du changement, qui n'est pas averti (null : tous le sont)
   */
  notify: (clientId: string | null) => void
}

/**
 * Identifiant du client d'une requête, null s'il n'en donne pas (script, assistant IA).
 *
 * @param headers En-têtes de la requête
 */
function clientIdOf(headers: Record<string, string | string[] | undefined>): string | null {
  const value = headers[CLIENT_ID_HEADER]
  return typeof value === 'string' && value !== '' ? value : null
}

/**
 * Crée la diffusion des changements d'un serveur.
 *
 * @param options.identifiedOnly Ne suit que les écritures d'un client identifié : en mode
 *   test, les appels directs des tests ne doivent pas rafraîchir l'app en plein scénario
 */
export function createChangeFeed({ identifiedOnly = false }: { identifiedOnly?: boolean } = {}): ChangeFeed {
  const streams = new Map<PassThrough, string | null>()
  let closing = false

  /** Écrit sur un flux ; un client qui ne lit plus est coupé, il se reconnectera. */
  function send(stream: PassThrough, message: string): void {
    if (stream.writableNeedDrain) stream.destroy()
    else stream.write(message)
  }

  function notify(clientId: string | null): void {
    for (const [stream, streamClientId] of streams) {
      if (clientId === null || streamClientId !== clientId) send(stream, CHANGE_MESSAGE)
    }
  }

  return {
    notify,

    watch(fastify) {
      fastify.addHook('onResponse', async (req, reply) => {
        if (READ_METHODS.has(req.method) || reply.statusCode < 200 || reply.statusCode >= 300) return
        if (SILENT_ROUTES.has(req.routeOptions.url ?? '')) return
        const clientId = clientIdOf(req.headers)
        if (clientId === null && identifiedOnly) return
        notify(clientId)
      })
    },

    async routes(fastify) {
      const heartbeat = setInterval(() => {
        for (const stream of streams.keys()) send(stream, HEARTBEAT_MESSAGE)
      }, HEARTBEAT_MS)
      heartbeat.unref()

      // Avant l'arrêt de l'écoute : un flux ouvert retiendrait la fermeture du serveur
      fastify.addHook('preClose', async () => {
        closing = true
        clearInterval(heartbeat)
        for (const stream of streams.keys()) stream.end()
      })

      /**
       * GET /events
       *
       * @returns Flux text/event-stream, un événement `change` par écriture d'un autre client
       */
      fastify.get(
        EVENTS_PATH,
        { schema: { description: 'Changements faits par les autres clients, en direct (SSE)', tags: ['Events'] } },
        async (req, reply) => {
          if (closing) return reply.code(503).send({ error: 'Serveur en cours d’arrêt' })

          const stream = new PassThrough()
          streams.set(stream, clientIdOf(req.headers))
          stream.once('close', () => streams.delete(stream))
          // Premier envoi immédiat : le client sait que le flux est ouvert
          stream.write(': connected\n\n')

          return reply
            .headers({
              'content-type': 'text/event-stream; charset=utf-8',
              'cache-control': 'no-cache, no-transform',
              // Pas de mise en tampon par nginx, ni de connexion gardée après la fin du flux
              'x-accel-buffering': 'no',
              connection: 'close',
            })
            .send(stream)
        },
      )
    },
  }
}
