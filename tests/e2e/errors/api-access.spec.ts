import { request as httpRequest } from 'node:http'
import { test, expect } from '../../fixtures/test'
import { API, API_HEADERS } from '../../helpers/api.helper'
import { TEST_RENDERER_PORT } from '../../helpers/renderer.helper'

/**
 * Tests E2E du contrôle d'accès de l'API locale (cf. apiAccess.helper.ts) :
 * jeton du lancement exigé, en-tête Host de la machine seulement, écoute sur
 * 127.0.0.1. Les appels du renderer passent, les tests d'interface le montrent.
 *
 * Appels faits par `fetch` de Node, hors du client authentifié des fixtures.
 */

test.use({ ui: false })

/**
 * GET brut par `node:http`, avec un en-tête Host choisi (que `fetch` ne laisse
 * pas poser).
 *
 * @param path Chemin de la route
 * @param headers En-têtes envoyés, Host compris
 * @returns Le statut de la réponse
 */
function rawGet(path: string, headers: Record<string, string>): Promise<number> {
  const url = new URL(path, API)
  return new Promise((resolve, reject) => {
    const req = httpRequest({ host: url.hostname, port: url.port, path: url.pathname, headers }, (res) => {
      res.resume()
      resolve(res.statusCode ?? 0)
    })
    req.on('error', reject)
    req.end()
  })
}

// Contrôle propre à l'API intégrée : le serveur autonome a le sien (cf. tests/server)
test.describe('API locale', { tag: '@local' }, () => {
  test('refuse un appel sans jeton ou avec un faux jeton (401)', async () => {
    const missing = await fetch(`${API}/boards`)
    expect(missing.status).toBe(401)
    expect(missing.headers.get('www-authenticate')).toBe('Bearer')

    const wrong = await fetch(`${API}/boards`, { headers: { authorization: 'Bearer faux-jeton' } })
    expect(wrong.status).toBe(401)

    // Route de remise à zéro des tests comprise
    expect((await fetch(`${API}/test/reset`, { method: 'POST' })).status).toBe(401)
  })

  test('accepte un appel avec le jeton du lancement', async () => {
    const res = await fetch(`${API}/boards`, { headers: API_HEADERS })
    expect(res.status).toBe(200)
  })

  test('refuse un en-tête Host étranger, même avec le jeton (403)', async () => {
    const { port } = new URL(API)
    expect(await rawGet('/boards', { ...API_HEADERS, host: `127.0.0.1:${port}` })).toBe(200)
    expect(await rawGet('/boards', { ...API_HEADERS, host: `localhost:${port}` })).toBe(200)
    expect(await rawGet('/boards', { ...API_HEADERS, host: `attaquant.example:${port}` })).toBe(403)
    expect(await rawGet('/boards', { ...API_HEADERS, host: '127.0.0.1:80' })).toBe(403)
  })

  test('laisse passer la requête CORS préalable du renderer, sans jeton', async () => {
    const res = await fetch(`${API}/boards`, {
      method: 'OPTIONS',
      headers: {
        origin: `http://localhost:${TEST_RENDERER_PORT}`,
        'access-control-request-method': 'GET',
        'access-control-request-headers': 'authorization',
      },
    })
    expect(res.status).toBe(204)
  })

  test("n'écoute que sur 127.0.0.1", async () => {
    const { port } = new URL(API)
    await expect(fetch(`http://[::1]:${port}/boards`, { headers: API_HEADERS })).rejects.toThrow()
  })
})
