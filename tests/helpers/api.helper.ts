import { randomBytes } from 'node:crypto'
import { API_HOST, testApiPort } from '@core/shared/api.constants'

/**
 * Index du worker Playwright en cours, transmis à l'app qu'il lance : chaque
 * worker a sa propre instance, avec sa base et son port (cf. test.constants.ts).
 */
export const TEST_INDEX = Number(process.env.TEST_PARALLEL_INDEX ?? 0)

/** URL du serveur Fastify de l'app lancée en mode test par ce worker. */
export const API = `http://${API_HOST}:${testApiPort(TEST_INDEX)}`

/**
 * Jeton de l'API, tiré une fois par worker et imposé à l'app qu'il lance
 * (cf. API_TOKEN_ENV) : les appels directs des tests l'envoient.
 */
export const API_TOKEN = randomBytes(32).toString('base64url')

/** En-têtes d'un appel direct à l'API : le jeton du worker. */
export const API_HEADERS = { authorization: `Bearer ${API_TOKEN}` }
