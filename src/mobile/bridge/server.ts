import { App } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { createServerSession } from '@core/client/serverSession'
import { EDITION_CAPABILITIES } from '@core/shared/edition.constants'
import { forgetToken, readConnection, saveConnection } from './connection'

/**
 * Pont `server` de l'app Android : la session partagée avec NexTask Client
 * (cf. core/client/serverSession), tenue par la webview. Le flux des changements
 * se ferme en arrière-plan et se rouvre au retour, données relues.
 */

const dataListeners = new Set<() => void>()

/** Vérifie le serveur enregistré, puis installe le pont. */
export async function installServer(): Promise<void> {
  const session = createServerSession({
    clientId: crypto.randomUUID(),
    // La webview est servie en https : elle ne peut pas appeler un serveur en http
    httpsOnly: Capacitor.isNativePlatform(),
    save: saveConnection,
    forgetToken,
    dataChanged: () => dataListeners.forEach((listener) => listener()),
    reload: () => globalThis.location.reload(),
  })
  await session.open(await readConnection())
  const { url, status } = session.info()

  globalThis.server = {
    url,
    status,
    edition: 'mobile',
    capabilities: EDITION_CAPABILITIES.mobile,
    headers: () => {
      const { authorization, extraHeaders } = session.info()
      return { ...extraHeaders, ...(authorization ? { Authorization: authorization } : {}) }
    },
    check: session.check,
    connect: session.connect,
    disconnect: session.disconnect,
    onDataChanged: (callback) => {
      dataListeners.add(callback)
      return () => dataListeners.delete(callback)
    },
  }

  await App.addListener('appStateChange', ({ isActive }) => {
    if (isActive) session.resume()
    else session.pause()
  })
}
