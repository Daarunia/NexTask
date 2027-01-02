import Fastify, { type FastifyInstance, type FastifyPluginAsync } from 'fastify'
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
import reminderRoutes from './routes/reminder.routes.js'
import type { TestResetHooks } from './routes/test.routes.js'
import fastifyCors from '@fastify/cors'
import { applyDatabasePragmas } from './prismaClient.js'
import { registerRateLimit } from './helpers/rateLimit.helper.js'
import { clearStaleDocumentUploads } from '../database/documentStore.js'
import type { AddressInfo } from 'node:net'
import { coreRuntime } from '../runtime.js'
import Logger from '../logger.js'
import { API_HOST, API_MIN_VERSION, API_VERSION } from '../shared/api.constants.js'
import { readFileSync } from 'node:fs'

/**
 * Lit un asset de la marque, en tolérant son absence (build de développement
 * sans copie des fichiers statiques).
 *
 * @param name Nom du fichier dans le dossier des assets
 * @returns Contenu du fichier, ou `null`
 */
function readBrandAsset(name: string): Buffer | null {
  const filePath = coreRuntime().staticAsset(name)
  return filePath ? readFileSync(filePath) : null
}

/** Préfixe de la documentation Swagger, servie sans jeton en dev (cf. main/backend/local.ts). */
export const DOCS_PREFIX = '/docs'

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

/** Construction du serveur, propre à celui qui démarre core. */
export interface BuildOptions {
  /** Origines autorisées à appeler l'API, en plus des requêtes sans en-tête Origin. */
  corsOrigins: string[]
  /** Routes ajoutées après celles de core (réglages en base du serveur autonome, par exemple). */
  plugins?: FastifyPluginAsync[]
  /** Remise à zéro propre à celui qui démarre core, appelée par POST /test/reset en mode test. */
  testHooks?: TestResetHooks
  /**
   * Appelé avant l'enregistrement des routes, sur l'instance racine : ses hooks
   * couvrent toutes les routes (authentification, langue par requête du serveur
   * autonome, par exemple).
   */
  setup?: (fastify: FastifyInstance) => void | Promise<void>
}

/** Options d'écoute du serveur, propres à celui qui le démarre. */
export interface ServerOptions extends BuildOptions {
  /** Port d'écoute, 0 pour un port choisi par le système. */
  port: number
  /** Interface d'écoute, la machine seule par défaut (toutes les interfaces : `0.0.0.0`). */
  host?: string
}

/**
 * Construit le serveur Fastify de core, routes enregistrées, sans le mettre à
 * l'écoute : `inject()` suffit pour l'interroger dans un test.
 *
 * @param options Origines autorisées, routes ajoutées et remise à zéro de test
 */
export async function buildServer({
  corsOrigins,
  plugins = [],
  testHooks = {},
  setup,
}: BuildOptions): Promise<FastifyInstance> {
  const { isDev, isTest } = coreRuntime()
  const fastify = Fastify({ logger: isDev ? true : { level: 'error' } })

  // Pragmas SQLite (WAL, etc.) avant de servir les premières requêtes.
  await applyDatabasePragmas()

  // Envois de documents interrompus par un arrêt brutal, sans attendre : rien n'en dépend
  void clearStaleDocumentUploads()

  // Enregistrer le plugin CORS
  //
  // Origine restreinte aux clients connus (pour le desktop : pas d'en-tête
  // Origin en prod, le renderer étant chargé en file://; serveur Vite en dev)
  // afin qu'une page web tierce ne puisse pas interroger l'API locale.
  const allowedOrigins = new Set(corsOrigins)
  fastify.register(fastifyCors, {
    origin: (origin, callback) => {
      callback(null, !origin || allowedOrigins.has(origin))
    },
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
    // Nom d'un document téléchargé, lu par l'app Android
    exposedHeaders: ['content-disposition'],
    // Requêtes préalables gardées dix minutes : un aller-retour de moins par appel sur un réseau mobile
    maxAge: 600,
  })

  // Limitation des requêtes, avant les routes qu'elle doit couvrir
  await registerRateLimit(fastify, { exemptAll: isTest })

  // Hooks de celui qui démarre core (jeton, langue), avant les routes qu'ils doivent
  // couvrir et après CORS : un refus garde ses en-têtes CORS, lisible par le renderer en dev
  await setup?.(fastify)

  // Sonde de santé : version de l'app et du contrat de l'API, que le client
  // compare à la sienne avant de travailler sur le serveur
  fastify.get(
    '/health',
    {
      schema: {
        description: "État du serveur, version de l'app et du contrat de l'API",
        tags: ['Health'],
        response: {
          200: {
            type: 'object',
            properties: {
              status: { type: 'string' },
              version: { type: 'string' },
              apiVersion: { type: 'integer' },
              apiMinVersion: { type: 'integer' },
            },
          },
        },
      },
    },
    async () => ({
      status: 'ok',
      version: coreRuntime().appVersion,
      apiVersion: API_VERSION,
      apiMinVersion: API_MIN_VERSION,
    }),
  )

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
  await fastify.register(reminderRoutes)

  // Routes de reset et de pilotage réservées aux tests E2E. Chargées à la
  // demande : l'image publiée du serveur autonome n'embarque pas leur fichier
  if (isTest) {
    const { default: testRoutes } = await import('./routes/test.routes.js')
    await fastify.register(testRoutes, testHooks)
  }

  // Routes de celui qui démarre core
  for (const plugin of plugins) {
    await fastify.register(plugin)
  }

  return fastify
}

/**
 * Construit puis démarre le serveur Fastify.
 *
 * @param options Port et interface d'écoute, origines autorisées, routes ajoutées et remise à zéro de test
 * @returns Le serveur à l'écoute, à fermer par `close()`
 * @throws Si le serveur n'a pas pu démarrer (port déjà pris en dev ou en test)
 */
export async function startServer({ port, host = API_HOST, ...buildOptions }: ServerOptions): Promise<FastifyInstance> {
  const fastify = await buildServer(buildOptions)

  try {
    await fastify.listen({ port, host })
    const address = fastify.server.address() as AddressInfo
    apiUrl = `http://${host === API_HOST ? API_HOST : 'localhost'}:${address.port}`
    Logger.info(`Fastify API -> ${apiUrl}`)
    if (coreRuntime().isDev) Logger.info(`Swagger UI -> ${apiUrl}${DOCS_PREFIX}`)
  } catch (err) {
    fastify.log.error(err)
    throw err
  }

  return fastify
}
