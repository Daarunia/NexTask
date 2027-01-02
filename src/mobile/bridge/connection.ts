import { Preferences } from '@capacitor/preferences'
import { KeychainAccess, SecureStorage } from '@aparajita/capacitor-secure-storage'
import type { Connection } from '@core/client/serverSession'
import { getLogger } from '../../renderer/utils/logger'

/**
 * Serveur enregistré sur le téléphone : adresse dans les préférences, jeton
 * chiffré par une clé de l'Android Keystore. Dans un navigateur (développement,
 * tests), les deux plugins se rabattent sur localStorage, sans chiffrement.
 */

const URL_KEY = 'server.url'
const TOKEN_KEY = 'server.token'

/**
 * Serveur et jeton enregistrés. Un jeton illisible (clé du Keystore perdue)
 * demande une nouvelle connexion au lieu d'empêcher l'ouverture.
 */
export async function readConnection(): Promise<Connection> {
  const { value: url } = await Preferences.get({ key: URL_KEY })
  let token: string | null = null
  try {
    const stored = await SecureStorage.get(TOKEN_KEY)
    token = typeof stored === 'string' ? stored : null
  } catch (error) {
    getLogger().warn('[serveur] Jeton enregistré illisible, nouvelle connexion demandée :', error)
  }
  return { url, token }
}

/**
 * Enregistre le serveur et son jeton.
 *
 * @param connection Adresse normalisée et jeton en clair
 */
export async function saveConnection(connection: { url: string; token: string }): Promise<void> {
  await SecureStorage.set(TOKEN_KEY, connection.token, false, false, KeychainAccess.whenUnlockedThisDeviceOnly)
  await Preferences.set({ key: URL_KEY, value: connection.url })
}

/** Oublie le jeton (déconnexion), en gardant l'adresse pour la prochaine connexion. */
export async function forgetToken(): Promise<void> {
  await SecureStorage.remove(TOKEN_KEY)
}
