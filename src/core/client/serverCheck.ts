import { API_MIN_VERSION, API_VERSION, isApiCompatible } from '../shared/api.constants.js'
import type { ServerStatus } from '../shared/edition.constants.js'

/**
 * Vérification d'un serveur NexTask par un de ses clients, sans Electron ni API
 * de Node : le main de NexTask Client et une webview l'appellent (testée contre
 * le serveur autonome, cf. tests/unit/server-check.spec.ts).
 */

/** Délai d'une requête de vérification. */
export const CHECK_TIMEOUT_MS = 5000

/**
 * Vérifie un serveur : joignable, version du contrat de l'API comprise, jeton accepté.
 *
 * @param url Adresse normalisée (cf. normalizeServerUrl)
 * @param token Jeton en clair
 * @param timeoutMs Délai de chaque requête
 * @returns État de la connexion à ce serveur
 */
export async function checkServer(url: string, token: string, timeoutMs = CHECK_TIMEOUT_MS): Promise<ServerStatus> {
  let health: Response
  try {
    health = await fetch(`${url}/health`, { signal: AbortSignal.timeout(timeoutMs) })
  } catch {
    return 'unreachable'
  }
  if (!health.ok) return 'unreachable'

  const { apiVersion, apiMinVersion = apiVersion } = (await health.json().catch(() => ({}))) as {
    apiVersion?: unknown
    apiMinVersion?: unknown // absente d'un serveur qui n'accepte que sa propre version
  }
  if (typeof apiVersion !== 'number' || typeof apiMinVersion !== 'number') return 'incompatible'
  const compatible = isApiCompatible(
    { version: API_VERSION, minVersion: API_MIN_VERSION },
    { version: apiVersion, minVersion: apiMinVersion },
  )
  if (!compatible) return 'incompatible'

  // Route protégée par le jeton, propre au serveur autonome
  try {
    const settings = await fetch(`${url}/settings`, {
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (settings.status === 401) return 'unauthorized'
    return settings.ok ? 'connected' : 'unreachable'
  } catch {
    return 'unreachable'
  }
}
