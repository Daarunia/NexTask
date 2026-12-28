import Fastify, { type FastifyInstance } from 'fastify'
import taskRoutes from './routes/task.routes.js'
import stageRoutes from './routes/stage.routes.js'
import boardRoutes from './routes/board.routes.js'
import tagRoutes from './routes/tag.routes.js'
import savedFilterRoutes from './routes/savedFilter.routes.js'
import checklistTemplateRoutes from './routes/checklistTemplate.routes.js'
import recurrenceRoutes from './routes/recurrence.routes.js'
import dataRoutes from './routes/data.routes.js'
import documentRoutes from './routes/document.routes.js'
import noteRoutes from './routes/note.routes.js'
import testRoutes, { type TestHost } from './routes/test.routes.js'
import fastifyCors from '@fastify/cors'
import { applyDatabasePragmas } from './prismaClient.js'
import { registerRateLimit } from './helpers/rateLimit.helper.js'
import { registerApiAccess } from './helpers/apiAccess.helper.js'
import { generateToken } from './helpers/auth.helper.js'
import { clearStaleDocumentUploads } from '../database/documentStore.js'
import type { AddressInfo } from 'node:net'
import { coreRuntime } from '../runtime.js'
import { API_HOST } from '../shared/api.constants.js'
import Logger from '../logger.js'
import { readFileSync } from 'node:fs'

/**
 * Lit un asset de la marque, en tolérant son absence (build de développement
 * sans copie des fichiers statiques).
 *
 * @param name Nom du fichier dans `src/main/static`
 * @returns Contenu du fichier, ou `null`
 */
function readBrandAsset(name: string): Buffer | null {
  const filePath = coreRuntime().server.staticAsset(name)
  return filePath ? readFileSync(filePath) : null
}

/** Préfixe de la documentation Swagger, servie sans jeton en dev (cf. registerApiAccess). */
const DOCS_PREFIX = '/docs'

/**
 * Enregistre Swagger et sa page de documentation sur `/docs`. Plugins chargés
 * dynamiquement, ce sont des dépendances de dev absentes de l'app packagée.
 *
 * La page s'ouvre sans jeton ; ses essais d'appel le demandent (bouton
 * « Authorize »), jeton écrit dans les logs du dev au démarrage.
 */
async function registerApiDocs(fastify: FastifyInstance) {
  const { default: swagger } = await import('@fastify/swagger')
  const { default: swaggerUI } = await import('@fastify/swagger-ui')

  await fastify.register(swagger, {
    openapi: {
      info: {
        title: 'NexTask API',
        description: 'API pour gérer les tâches',
        version: coreRuntime().appVersion,
      },
      components: {
        securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer' } },
      },
      security: [{ bearerAuth: [] }],
    },
  })

  // Marque appliquée à la documentation (onglet + bandeau).
  const logo = readBrandAsset('icon.svg')
  const favicons = [
    { name: 'favicon-32.png', sizes: '32x32' },
    { name: 'favicon-16.png', sizes: '16x16' },
  ]
    .map(({ name, sizes }) => ({ name, sizes, content: readBrandAsset(name) }))
    .filter((icon): icon is { name: string; sizes: string; content: Buffer } => icon.content !== null)
    .map(({ name, sizes, content }) => ({ filename: name, rel: 'icon', type: 'image/png', sizes, content }))

  // ---- point d'accés Swagger ----
  await fastify.register(swaggerUI, {
    routePrefix: DOCS_PREFIX,
    uiConfig: {
      docExpansion: 'full',
      deepLinking: false,
    },
    theme: {
      title: 'NexTask — API',
      favicon: favicons,
    },
    ...(logo ? { logo: { type: 'image/svg+xml', content: logo, href: DOCS_PREFIX } } : {}),
    staticCSP: true,
    transformStaticCSP: (header) => header,
  })
}

// URL du serveur une fois à l'écoute (port choisi par le système en prod)
let apiUrl: string | null = null

// Jeton du lancement, exigé de tous les appelants (cf. registerApiAccess)
let apiToken: string | null = null

/** Vrai une fois le serveur à l'écoute. */
export function isServerStarted(): boolean {
  return apiUrl !== null
}

/**
 * URL du serveur Fastify, pour les appels faits depuis le main et pour le
 * renderer (transmise par le preload).
 *
 * @throws Si le serveur n'a pas encore démarré
 */
export function getApiUrl(): string {
  if (!apiUrl) throw new Error('Serveur Fastify pas encore démarré')
  return apiUrl
}

/**
 * Jeton de l'API pour ce lancement, transmis au renderer par le preload.
 *
 * @throws Si le serveur n'a pas encore démarré
 */
export function getApiToken(): string {
  if (!apiToken) throw new Error('Serveur Fastify pas encore démarré')
  return apiToken
}

/**
 * En-têtes d'un appel à l'API depuis le main : le jeton.
 *
 * @throws Si le serveur n'a pas encore démarré
 */
export function getApiHeaders(): Record<string, string> {
  return { authorization: `Bearer ${getApiToken()}` }
}

/**
 * En-têtes d'un appel par `inject()` (serveur MCP) : le jeton, et l'hôte du
 * serveur, `inject()` posant sinon `Host: localhost:80`, refusé.
 *
 * @throws Si le serveur n'a pas encore démarré
 */
export function getApiInjectHeaders(): Record<string, string> {
  return { ...getApiHeaders(), host: new URL(getApiUrl()).host }
}

/**
 * Appel à l'API depuis le main, jeton compris.
 *
 * @param path Chemin de la route, relatif au serveur (`/data/export`)
 * @param init Options de `fetch`, en-têtes compris
 * @throws Si le serveur n'a pas encore démarré
 */
export function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers)
  for (const [name, value] of Object.entries(getApiHeaders())) headers.set(name, value)
  return fetch(`${getApiUrl()}${path}`, { ...init, headers })
}

// Instance à l'écoute, appelée sans réseau par le serveur MCP (cf. mcp/index.ts)
let apiServer: FastifyInstance | null = null

/**
 * Instance du serveur Fastify démarré.
 *
 * @throws Si le serveur n'a pas encore démarré
 */
export function getApiServer(): FastifyInstance {
  if (!apiServer) throw new Error('Serveur Fastify pas encore démarré')
  return apiServer
}

/** Options du démarrage du serveur, données par l'hôte. */
export interface ServerOptions {
  // Routes de test et remise à zéro propres à l'hôte, enregistrées avec les
  // routes de test de core (mode test seulement)
  testHost?: TestHost
}

/**
 * Démarre le serveur Fastify sur le port de l'environnement de core (cf. CoreServer).
 *
 * @param options Extensions fournies par l'hôte
 * @throws Si le serveur n'a pas pu démarrer (port déjà pris en dev ou en test)
 */
export async function startServer(options: ServerOptions = {}) {
  const { isDev, isTest, server } = coreRuntime()
  const fastify = Fastify({ logger: isDev ? true : { level: 'error' } })

  // Pragmas SQLite (WAL, etc.) avant de servir les premières requêtes.
  await applyDatabasePragmas()

  // Envois de documents interrompus par un arrêt brutal, sans attendre : rien n'en dépend
  void clearStaleDocumentUploads()

  // Enregistrer le plugin CORS
  //
  // Origine restreinte au renderer de l'app (pas d'en-tête Origin en prod,
  // le renderer étant chargé en file://; serveur Vite en dev) afin qu'une page
  // web tierce ne puisse pas interroger l'API locale.
  const allowedOrigins = new Set(server.rendererOrigin ? [server.rendererOrigin] : [])
  fastify.register(fastifyCors, {
    origin: (origin, callback) => {
      callback(null, !origin || allowedOrigins.has(origin))
    },
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
  })

  // Limitation des requêtes, avant les routes qu'elle doit couvrir
  await registerRateLimit(fastify)

  // Hôte et jeton contrôlés avant toute route (cf. apiAccess.helper.ts), après
  // CORS : un refus garde ses en-têtes CORS, lisible par le renderer en dev.
  // Jeton aléatoire à chaque lancement, imposé par les tests E2E qui appellent l'API
  const token = server.apiToken ?? generateToken()
  const access = registerApiAccess(fastify, { token, publicPrefixes: isDev ? [DOCS_PREFIX] : [] })

  // Documentation de l'API, en dev seulement : en prod le port est choisi par
  // le système, la page n'est donc pas joignable et ses dépendances ne sont pas
  // embarquées dans l'app
  if (isDev) {
    await registerApiDocs(fastify)
  }

  // Routes
  await fastify.register(taskRoutes)
  await fastify.register(stageRoutes)
  await fastify.register(boardRoutes)
  await fastify.register(tagRoutes)
  await fastify.register(savedFilterRoutes)
  await fastify.register(checklistTemplateRoutes)
  await fastify.register(recurrenceRoutes)
  await fastify.register(dataRoutes)
  await fastify.register(documentRoutes)
  await fastify.register(noteRoutes)

  // Routes réservées aux tests E2E, celles de core puis celles de l'hôte
  if (isTest) {
    await fastify.register(testRoutes, { host: options.testHost })
  }

  try {
    // Machine seule : jamais joignable depuis le réseau
    await fastify.listen({ port: server.port, host: API_HOST })
    const { port } = fastify.server.address() as AddressInfo
    access.setPort(port)
    apiUrl = `http://${API_HOST}:${port}`
    apiToken = token
    apiServer = fastify
    Logger.info(`Fastify API -> ${apiUrl}`)
    if (isDev) Logger.info(`Swagger UI -> ${apiUrl}${DOCS_PREFIX} (jeton : ${token})`)
  } catch (err) {
    fastify.log.error(err)
    throw err
  }
}
