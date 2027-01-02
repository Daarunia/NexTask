/**
 * Ports du serveur Fastify local, partagés entre le main et les tests E2E. Le
 * renderer reçoit l'URL du serveur démarré via le preload. Fichier sans import,
 * cf. settings.constants.ts.
 *
 * En prod, le système choisit un port libre : l'app installée ne bute jamais
 * sur un port déjà pris, ni ne parle au serveur d'une autre instance (dev,
 * tests) ou d'un autre logiciel.
 */

/** Port fixe en dev, pour garder Swagger à la même adresse. */
export const DEV_API_PORT = 3000

/** Port fixe en mode test, que les tests E2E appellent, distinct du dev pour lancer les deux à la fois. */
export const TEST_API_PORT = 3001

/**
 * Port du serveur de l'instance de test d'index donné, un par worker Playwright
 * (cf. test.constants.ts).
 *
 * @param index Index du worker Playwright
 */
export function testApiPort(index: number): number {
  return TEST_API_PORT + index
}

/**
 * Version du contrat de l'API, exposée par GET /health. Incrémentée à chaque
 * changement du contrat dont un client ou un serveur doit tenir compte (route
 * ajoutée dont le client a besoin, retirée ou renommée, corps ou réponse changés).
 */
export const API_VERSION = 1

/**
 * Plus ancienne version du contrat encore comprise, exposée elle aussi par
 * GET /health. À relever jusqu'à API_VERSION quand le changement est
 * incompatible : un client et un serveur mis à jour à des moments différents
 * (APK installé à la main, image Docker) se refusent alors, pour ne pas abîmer
 * une base qu'ils ne comprendraient pas.
 */
export const API_MIN_VERSION = 1

/** Versions du contrat de l'API comprises par un client ou un serveur. */
export interface ApiVersionRange {
  version: number // version parlée
  minVersion: number // plus ancienne version comprise de l'autre côté
}

/**
 * Vrai si un client et un serveur se comprennent : chacun accepte la version de l'autre.
 *
 * @param client Versions du client
 * @param server Versions du serveur
 */
export function isApiCompatible(client: ApiVersionRange, server: ApiVersionRange): boolean {
  return server.version >= client.minVersion && client.version >= server.minVersion
}

/**
 * Origine des requêtes de l'app Android : sa webview sert l'interface depuis
 * cette adresse interne au téléphone. Toujours autorisée par le serveur
 * autonome, qui exige de toute façon son jeton.
 */
export const MOBILE_APP_ORIGIN = 'https://localhost'

/**
 * Interface d'écoute du serveur : la machine seule, jamais le réseau. Adresse
 * IPv4 explicite : `localhost` peut aussi ouvrir `::1`.
 */
export const API_HOST = '127.0.0.1'

/**
 * Variable d'environnement qui impose le jeton de l'API aux instances lancées
 * par les tests E2E, qui l'envoient dans leurs appels directs. Lue seulement
 * en mode test, hors app packagée (cf. TEST_API_TOKEN dans main/constants.ts).
 */
export const API_TOKEN_ENV = 'NEXTASK_TEST_API_TOKEN'

/** Flux des changements faits par les autres clients (Server-Sent Events, serveur autonome). */
export const EVENTS_PATH = '/events'

/** Événement de ce flux : des données ont changé, à relire. */
export const CHANGE_EVENT = 'change'

/**
 * En-tête qui identifie l'app sur ses requêtes, tiré à chaque lancement : le
 * serveur ne lui renvoie pas ses propres changements.
 */
export const CLIENT_ID_HEADER = 'x-nextask-client'
