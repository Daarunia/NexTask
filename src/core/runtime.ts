import type { DataSettings } from './shared/settings.schema.js'

/**
 * Environnement de core, fourni par l'hôte qui le fait tourner.
 *
 * core (serveur, base, tâches de fond) ne dépend ni d'Electron ni du main :
 * l'app desktop lui donne au démarrage, par `configureCore()`, ses chemins et
 * ses réglages (cf. src/main/coreRuntime.ts), le serveur autonome les siens (cf.
 * src/server/app.ts). La langue des textes se branche à part (cf. i18n.ts) :
 * NexTask Client s'en sert sans faire tourner core.
 *
 * Rien n'est lu à l'import : les modules de core passent par `coreRuntime()`
 * ou par les façades ci-dessous au moment de l'appel, l'hôte pouvant importer
 * core avant de le configurer.
 */

/**
 * Réglages lus par core, tenus par l'hôte : electron-store dans l'app desktop,
 * la base pour le serveur autonome (cf. database/serverSettings.ts).
 *
 * Les réglages « données » seuls (cf. DATA_SETTINGS_KEYS) : ceux de l'appareil
 * (thème, fenêtres, notifications, dernier tableau affiché…) restent hors de
 * core. Le tableau de repli de l'ajout rapide est envoyé par le client.
 */
export interface CoreSettings {
  /** Valeur d'un réglage. */
  get<K extends keyof DataSettings>(key: K): DataSettings[K]
  /** Tous les réglages. */
  all(): DataSettings
}

/** Emplacements des fichiers de core. */
export interface CorePaths {
  database: string // fichier SQLite utilisé jusqu'à l'arrêt
  customDatabase: boolean // base hors de l'emplacement par défaut (dossier choisi par l'utilisateur)
  migrations: string // dossier des migrations Prisma
  seeds: string // dossier des seeds, une langue par sous-dossier
  backups: string // dossier des sauvegardes automatiques
}

/** Environnement complet fourni par l'hôte. */
export interface CoreRuntime {
  appVersion: string
  isDev: boolean
  isTest: boolean // lancé par les tests E2E : routes /test, base et dossiers de test
  paths: CorePaths
  settings: CoreSettings
  staticAsset(name: string): string | undefined // chemin d'un asset de la marque (documentation de l'API en dev)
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

/** Réglages de core, lus au moment de l'appel : un changement est suivi sans redémarrage. */
export const appSettings: CoreSettings = {
  get: (key) => coreRuntime().settings.get(key),
  all: () => coreRuntime().settings.all(),
}

/** Textes de core et langue active (cf. i18n.ts), à portée des mêmes imports que l'environnement. */
export { coreLocale as currentLocale, t, translate } from './i18n.js'
