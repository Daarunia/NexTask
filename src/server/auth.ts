/**
 * Authentification des clients du serveur autonome : un jeton unique, envoyé
 * dans l'en-tête `Authorization: Bearer <jeton>` et comparé en temps constant
 * (cf. core/server/helpers/auth.helper.ts).
 */

/** Chemins ouverts sans jeton (sonde de santé de Docker ou d'un reverse proxy). */
export const PUBLIC_PATHS: ReadonlySet<string> = new Set(['/health'])

/**
 * Chemin d'une URL de requête, sans sa chaîne de requête.
 *
 * @param url URL de la requête (`/health?x=1`)
 */
export function requestPath(url: string): string {
  const query = url.indexOf('?')
  return query === -1 ? url : url.slice(0, query)
}
