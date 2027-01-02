import { setLogger } from '@core/logger'
import { installDocuments } from './documents'
import { installNotifications } from './notifications'
import { installServer } from './server'
import { installSettings } from './settings'

/**
 * Ponts de l'app Android, à la place du preload d'Electron (cf.
 * renderer/types/global.d.ts). Ceux du bureau que les composants partagés
 * n'appellent jamais sur mobile (dossiers, base, MCP, outils de développement)
 * ne sont pas installés.
 */
export async function installBridges(): Promise<void> {
  // Journaux dans la console de la webview (logcat) ; seuls avertissements et erreurs une fois compilée
  const silent = () => undefined
  setLogger(import.meta.env.DEV ? console : { debug: silent, info: silent, warn: console.warn, error: console.error })

  const never = () => () => undefined
  globalThis.quickAdd = {
    getStatus: async () => ({ shortcut: '', unavailable: true }),
    close: () => undefined,
    resize: () => undefined,
    notifyCreated: () => undefined,
    onTaskCreated: never,
  }
  // Occurrences créées par le serveur, annoncées par le flux des changements
  globalThis.recurrence = { onTasksCreated: never }

  installDocuments()
  await installSettings()
  await installNotifications()
  await installServer()
}
