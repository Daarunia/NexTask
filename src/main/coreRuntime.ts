import { configureCore } from '../core/runtime.js'
import { APP_VERSION, BACKUPS_PATH, IS_DEV, IS_TEST, MIGRATIONS_PATH, SEEDS_PATH, staticAsset } from './constants.js'
import { DB_PATH, IS_CUSTOM_DB } from './database/location.js'
import { settingsStore } from './stores/settings.js'

/**
 * Branche l'environnement de core sur celui de l'app desktop : chemins et
 * réglages de src/main/constants.ts, emplacement de la base choisi par
 * l'utilisateur et réglages d'electron-store. Appelé par le backend local (cf.
 * backend/local.ts), avant tout appel à core : NexTask Client n'embarque pas
 * core. La langue est branchée par main.ts, pour les deux éditions.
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
    settings: {
      get: (key) => settingsStore.get(key),
      all: () => settingsStore.store,
    },
    staticAsset,
  })
}
