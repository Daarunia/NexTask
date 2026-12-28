import type { FastifyInstance } from 'fastify'
import type { IncomingHttpHeaders } from 'node:http'
import { API_HOST } from '../../shared/api.constants.js'
import { createTokenCheck } from './auth.helper.js'

/**
 * Accès à l'API locale, contrôlé avant toute route.
 *
 * - En-tête `Host` de la machine seulement (`127.0.0.1:<port>` ou
 *   `localhost:<port>`), sinon 403 : une page web qui ferait pointer son propre
 *   nom de domaine sur `127.0.0.1` (DNS rebinding) envoie son nom, refusé.
 * - Jeton du lancement en `Authorization: Bearer <jeton>`, sinon 401 : un autre
 *   processus de la machine ne peut plus appeler l'API sans le connaître.
 *
 * Seules échappent au jeton les requêtes CORS préalables (le navigateur ne les
 * accompagne jamais d'un jeton) et les routes publiques (documentation Swagger
 * en dev, qu'un navigateur ouvre sans en-tête).
 */

/** Requête vue par le contrôle d'accès. */
export interface ApiAccessRequest {
  /** Méthode HTTP. */
  method: string
  /** Motif de la route trouvée (`/tasks/:id`), absent sans route. */
  route?: string
  /** En-têtes reçus. */
  headers: IncomingHttpHeaders
}

/** Refus d'une requête : statut et motif. */
export interface ApiAccessDenial {
  statusCode: 401 | 403
  error: string
}

/** Contrôle d'accès d'une instance. */
export interface ApiAccessRules {
  /** Dit si un en-tête Authorization porte le jeton attendu. */
  isAuthorized: (header: string | undefined) => boolean
  /** En-têtes Host acceptés, en minuscules. */
  allowedHosts: ReadonlySet<string>
  /** Préfixes des routes servies sans jeton. */
  publicPrefixes?: readonly string[]
}

/**
 * En-têtes Host de la machine pour un port : seuls acceptés.
 *
 * @param port Port d'écoute du serveur
 */
export function loopbackHosts(port: number): Set<string> {
  return new Set([`${API_HOST}:${port}`, `localhost:${port}`])
}

/**
 * Vrai pour une route sous l'un des préfixes publics.
 *
 * @param route Motif de la route trouvée
 * @param prefixes Préfixes publics
 */
function isPublicRoute(route: string | undefined, prefixes: readonly string[]): boolean {
  if (!route) return false
  return prefixes.some((prefix) => route === prefix || route.startsWith(`${prefix}/`))
}

/**
 * Vrai pour une requête CORS préalable (`OPTIONS` avec
 * `Access-Control-Request-Method`), que le navigateur envoie sans jeton.
 *
 * @param request Requête reçue
 */
function isPreflight(request: ApiAccessRequest): boolean {
  return request.method === 'OPTIONS' && request.headers['access-control-request-method'] !== undefined
}

/**
 * Contrôle d'accès d'une requête : hôte d'abord, puis jeton.
 *
 * @param request Requête reçue
 * @param rules Jeton, hôtes acceptés, routes publiques
 * @returns Le refus, ou `null` si la requête passe
 */
export function checkApiAccess(request: ApiAccessRequest, rules: ApiAccessRules): ApiAccessDenial | null {
  const host = (request.headers.host ?? '').toLowerCase()
  if (!rules.allowedHosts.has(host)) return { statusCode: 403, error: 'Invalid host.' }

  if (isPreflight(request) || isPublicRoute(request.route, rules.publicPrefixes ?? [])) return null
  if (!rules.isAuthorized(request.headers.authorization)) return { statusCode: 401, error: 'Missing or invalid token.' }
  return null
}

/** Options du contrôle d'accès d'une instance. */
export interface ApiAccessOptions {
  /** Jeton exigé. */
  token: string
  /** Préfixes des routes servies sans jeton (documentation en dev). */
  publicPrefixes?: readonly string[]
}

/** Contrôle posé sur une instance, à compléter du port une fois à l'écoute. */
export interface ApiAccess {
  /**
   * Fixe le port d'écoute, connu après `listen()` (port libre en prod) :
   * avant, aucun hôte n'est accepté.
   */
  setPort(port: number): void
}

/**
 * Pose le contrôle d'accès en `onRequest` : avant la lecture du corps, une
 * requête refusée n'envoie pas de document. Les appels par `inject()` (serveur
 * MCP) passent par le même contrôle, avec le jeton et l'hôte du serveur.
 *
 * @param fastify Instance du serveur, avant ses routes
 * @param options Jeton et routes publiques
 */
export function registerApiAccess(fastify: FastifyInstance, { token, publicPrefixes }: ApiAccessOptions): ApiAccess {
  const isAuthorized = createTokenCheck(token)
  let allowedHosts: ReadonlySet<string> = new Set()

  fastify.addHook('onRequest', async (request, reply) => {
    const denial = checkApiAccess(
      { method: request.method, route: request.routeOptions.url, headers: request.headers },
      { isAuthorized, allowedHosts, publicPrefixes },
    )
    if (!denial) return
    if (denial.statusCode === 401) reply.header('www-authenticate', 'Bearer')
    return reply.code(denial.statusCode).send({ error: denial.error })
  })

  return {
    setPort(port) {
      allowedHosts = loopbackHosts(port)
    },
  }
}
