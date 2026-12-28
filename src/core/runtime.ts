import type { AppSettings, Locale } from './shared/settings.constants.js'
import type { ImportProblemCode } from './shared/data.constants.js'
import type { DEFAULT_STAGE_KEYS } from './server/helpers/board.helper.js'

/**
 * Environnement de core, fourni par l'hôte qui le fait tourner.
 *
 * core (serveur, base, tâches de fond) ne dépend ni d'Electron ni du main :
 * l'app desktop lui donne au démarrage, par `configureCore()`, ses chemins, ses
 * paramètres et ses textes localisés (cf. src/main/coreRuntime.ts). Un autre
 * hôte (serveur seul, tests) fournirait les siens.
 *
 * Rien n'est lu à l'import : les modules de core passent par `coreRuntime()`
 * ou par les façades ci-dessous au moment de l'appel, l'hôte pouvant importer
 * core avant de le configurer.
 */

/** Paramètres de l'app lus par core, tenus par l'hôte (electron-store dans l'app desktop). */
export interface CoreSettings {
  /** Valeur d'un paramètre. */
  get<K extends keyof AppSettings>(key: K): AppSettings[K]
  /** Tous les paramètres. */
  all(): AppSettings
}

/** Colonnes d'un nouveau tableau en mode `default` (cf. DEFAULT_STAGE_KEYS). */
type DefaultStageKey = (typeof DEFAULT_STAGE_KEYS)[number]

/**
 * Clés des textes traduits par core, en chemin pointé : noms par défaut des
 * tableaux, colonnes et copies de modèles, motifs des refus d'import. L'hôte
 * vérifie qu'elles existent dans ses catalogues (cf. src/main/coreRuntime.ts).
 */
export type CoreMessageKey =
  | 'boards.defaultName'
  | `boards.defaultStages.${DefaultStageKey}`
  | 'checklists.copyName'
  | `importProblems.${ImportProblemCode}`

/** Valeurs des paramètres `{nom}` d'un texte. */
export type MessageParams = Record<string, string | number>

/** Textes localisés de core, dans les catalogues de l'hôte. */
export interface CoreI18n {
  /** Langue active de l'interface. */
  locale(): Locale
  /** Texte dans une langue donnée, quelle que soit la langue active. */
  translate(locale: Locale, key: CoreMessageKey, params?: MessageParams): string
}

/** Emplacements des fichiers de core. */
export interface CorePaths {
  database: string // fichier SQLite utilisé jusqu'à l'arrêt
  customDatabase: boolean // base hors de l'emplacement par défaut (dossier choisi par l'utilisateur)
  migrations: string // dossier des migrations Prisma
  seeds: string // dossier des seeds, une langue par sous-dossier
  backups: string // dossier des sauvegardes automatiques
}

/** Réglages du serveur Fastify. */
export interface CoreServer {
  port: number // 0 pour un port choisi par le système
  rendererOrigin: string | null // origine du renderer servi en HTTP (dev, test), seule acceptée par le CORS
  apiToken?: string // jeton de l'API imposé par l'hôte (tests E2E), sinon tiré à chaque lancement
  staticAsset(name: string): string | undefined // chemin d'un asset de la marque (documentation de l'API)
}

/** Environnement complet fourni par l'hôte. */
export interface CoreRuntime {
  appVersion: string
  isDev: boolean
  isTest: boolean // lancé par les tests E2E : routes /test, base et dossiers de test
  paths: CorePaths
  server: CoreServer
  settings: CoreSettings
  i18n: CoreI18n
}

let current: CoreRuntime | null = null

/**
 * Branche l'environnement de core, au démarrage de l'hôte, avant tout appel à core.
 *
 * @param runtime Environnement fourni par l'hôte
 */
export function configureCore(runtime: CoreRuntime): void {
  current = runtime
}

/**
 * Environnement de core.
 *
 * @throws Si l'hôte ne l'a pas encore branché
 */
export function coreRuntime(): CoreRuntime {
  if (!current) throw new Error('Environnement de core non configuré : configureCore() doit être appelé au démarrage')
  return current
}

/** Paramètres de l'app, lus au moment de l'appel. */
export const appSettings: CoreSettings = {
  get: (key) => coreRuntime().settings.get(key),
  all: () => coreRuntime().settings.all(),
}

/** Langue active de l'interface. */
export function currentLocale(): Locale {
  return coreRuntime().i18n.locale()
}

/**
 * Texte dans une langue donnée (les journaux restent en français).
 *
 * @param locale Langue du texte
 * @param key Clé du texte
 * @param params Valeurs des paramètres `{nom}`
 */
export function translate(locale: Locale, key: CoreMessageKey, params?: MessageParams): string {
  return coreRuntime().i18n.translate(locale, key, params)
}

/**
 * Texte dans la langue active de l'interface.
 *
 * @param key Clé du texte
 * @param params Valeurs des paramètres `{nom}`
 */
export function t(key: CoreMessageKey, params?: MessageParams): string {
  return translate(currentLocale(), key, params)
}
