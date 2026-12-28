import type { FastifyPluginAsync } from 'fastify'
import { coreRuntime } from '../core/runtime.js'

/**
 * Accès MCP des assistants IA au serveur autonome (NEXTASK_MCP=1) : `/mcp` sur
 * le port de l'API, avec le jeton des clients, vérifié avant toute route (cf.
 * app.ts). Les outils passent par les routes de l'API, comme dans l'app locale,
 * et leurs écritures sont diffusées aux clients (cf. changes.ts).
 *
 * Le SDK MCP n'est importé que si l'accès est ouvert.
 *
 * @param token Jeton du serveur, joint aux appels des outils
 */
export function mcpAccess(token: string): FastifyPluginAsync {
  return async (fastify) => {
    const [{ mcpRoutes }, { injectApi }] = await Promise.all([
      import('../core/server/mcp/index.js'),
      import('../core/server/mcp/api.js'),
    ])
    const api = injectApi(fastify, { headers: { authorization: `Bearer ${token}` } })

    await fastify.register(mcpRoutes, {
      version: coreRuntime().appVersion,
      createContext: () => ({ api, now: () => new Date() }),
    })
  }
}
