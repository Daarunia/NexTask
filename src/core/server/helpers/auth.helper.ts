import { randomBytes, timingSafeEqual } from 'node:crypto'

/**
 * Jeton d'accès d'un client à une API : en-tête `Authorization: Bearer <jeton>`.
 *
 * La comparaison se fait en temps constant : le début du jeton attendu ne se
 * devine pas au temps de réponse. Seule sa longueur le pourrait, fixe et
 * publique (cf. `generateToken`).
 */

/** Octets aléatoires d'un jeton généré (256 bits). */
const TOKEN_BYTES = 32

/**
 * Nouveau jeton aléatoire, en base64url (43 caractères, sans `=`).
 */
export function generateToken(): string {
  return randomBytes(TOKEN_BYTES).toString('base64url')
}

/**
 * Vérificateur d'en-tête Authorization pour un jeton attendu.
 *
 * @param expectedToken Jeton attendu
 * @returns Fonction qui dit si un en-tête porte ce jeton
 */
export function createTokenCheck(expectedToken: string): (header: string | undefined) => boolean {
  const expected = Buffer.from(expectedToken, 'utf8')

  return (header) => {
    const match = /^Bearer\s+(\S+)\s*$/i.exec(header ?? '')
    if (!match) return false
    const received = Buffer.from(match[1], 'utf8')
    // timingSafeEqual refuse deux longueurs différentes
    return received.length === expected.length && timingSafeEqual(received, expected)
  }
}
