import { configureCore } from '../core/runtime.js'
import {
  API_PORT,
  APP_VERSION,
  BACKUPS_PATH,
  DEV_RENDERER_URL,
  IS_DEV,
  IS_TEST,
  MIGRATIONS_PATH,
  SEEDS_PATH,
  staticAsset,
  TEST_API_TOKEN,
} from './constants.js'
import { DB_PATH, IS_CUSTOM_DB } from './database/location.js'
import { settingsStore } from './stores/settings.js'
import { getLocale, translate } from './i18n.js'

/**
 * Branche l'environnement de core sur celui de l'app desktop : chemins et
 * réglages de src/main/constants.ts, emplacement de la base choisi par
 * l'utilisateur, paramètres d'electron-store et textes des catalogues du main.
 * À appeler au chargement de main.ts, avant tout appel à core.
 */
export function setupCoreRuntime(): void {
  configureCore({
    appVersion: APP_VERSION,
    isDev: IS_DEV,
    isTest: IS_TEST,
    paths: {
      database: DB_PATH,
      customDatabase: IS_CUSTOM_DB,
      migrations: MIGRATIONS_PATH,
      seeds: SEEDS_PATH,
      backups: BACKUPS_PATH,
    },
    server: {
      port: API_PORT,
      rendererOrigin: DEV_RENDERER_URL,
      apiToken: TEST_API_TOKEN,
      staticAsset,
    },
    settings: {
      get: (key) => settingsStore.get(key),
      all: () => settingsStore.store,
    },
    i18n: {
      locale: getLocale,
      // Les clés de core (CoreMessageKey) passent pour des clés du main : une clé
      // de core absente des catalogues du main ferait échouer la compilation ici
      translate: (locale, key, params) => translate(locale, key, params),
    },
  })
}
