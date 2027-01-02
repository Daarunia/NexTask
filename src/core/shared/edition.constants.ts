/**
 * Éditions de l'app et état de sa connexion à l'API, partagés entre le
 * main, le preload et le renderer. Fichier sans import, cf. settings.constants.ts.
 *
 * - `local` : NexTask, l'API et la base embarquées dans l'app ;
 * - `client` : NexTask Client, sans API ni base, branché sur un serveur NexTask
 *   (src/server) par son adresse et son jeton ;
 * - `mobile` : l'app Android (src/mobile), branchée elle aussi sur un serveur.
 *
 * L'édition desktop est fixée à la compilation (cf. scripts/private/edition.ts).
 */

/** Éditions de l'app. */
export const EDITIONS = ['local', 'client', 'mobile'] as const

/** Édition de l'app. */
export type Edition = (typeof EDITIONS)[number]

/** Fonctions propres à l'édition, que le renderer affiche ou masque. */
export interface EditionCapabilities {
  databaseLocation: boolean // emplacement de la base, à déplacer ou changer
  dataFolder: boolean // dossiers des données et de la base, à ouvrir
  serverConnection: boolean // connexion à un serveur, à changer ou retirer
  dataSettingsInApi: boolean // réglages « données » lus et écrits par GET / PATCH /settings
  mcp: boolean // accès MCP des assistants IA, servi par l'API de la machine
}

// Données sur un serveur : rien à déplacer ni à ouvrir sur l'appareil
const REMOTE_CAPABILITIES: EditionCapabilities = {
  databaseLocation: false,
  dataFolder: false,
  serverConnection: true,
  dataSettingsInApi: true,
  mcp: false,
}

/** Fonctions de chaque édition. */
export const EDITION_CAPABILITIES: Record<Edition, EditionCapabilities> = {
  local: { databaseLocation: true, dataFolder: true, serverConnection: false, dataSettingsInApi: false, mcp: true },
  client: REMOTE_CAPABILITIES,
  mobile: REMOTE_CAPABILITIES,
}

/**
 * État de la connexion à l'API :
 * - `connected` : API joignable, de version comprise, jeton accepté ;
 * - `missing` : aucun serveur enregistré (premier lancement du client) ;
 * - `invalid` : adresse enregistrée illisible (ni http ni https) ;
 * - `insecure` : adresse en http, que l'app Android ne peut pas joindre ;
 * - `unreachable` : serveur injoignable ou en erreur ;
 * - `unauthorized` : jeton refusé ;
 * - `incompatible` : version du contrat de l'API non comprise (cf. isApiCompatible).
 */
export const SERVER_STATUSES = [
  'connected',
  'missing',
  'invalid',
  'insecure',
  'unreachable',
  'unauthorized',
  'incompatible',
] as const

/** État de la connexion à l'API. */
export type ServerStatus = (typeof SERVER_STATUSES)[number]

/** Connexion à l'API, lue par le preload à l'ouverture de chaque fenêtre. */
export interface ServerInfo {
  edition: Edition
  url: string // adresse de l'API, vide tant qu'aucun serveur n'est enregistré
  authorization: string | null // en-tête Authorization des requêtes, null sans jeton
  extraHeaders: Record<string, string> // autres en-têtes des requêtes (identifiant de NexTask Client)
  capabilities: EditionCapabilities
  status: ServerStatus
}

/** Résultat d'un test ou d'un changement de connexion demandé depuis l'interface. */
export interface ServerConnectResult {
  status: ServerStatus
  url: string // adresse normalisée (espaces et barre finale retirés)
}
