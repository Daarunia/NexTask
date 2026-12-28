import { afterEach, describe, expect, it } from 'vitest'
import Fastify, { type FastifyInstance } from 'fastify'
import fastifyCors from '@fastify/cors'
import {
  checkApiAccess,
  loopbackHosts,
  registerApiAccess,
  type ApiAccessRules,
} from '@core/server/helpers/apiAccess.helper'
import { createTokenCheck } from '@core/server/helpers/auth.helper'
import { injectApi } from '@core/server/mcp/api'

/**
 * Contrôle d'accès de l'API locale : hôte de la machine, puis jeton du
 * lancement ; requêtes CORS préalables et routes publiques sans jeton.
 */

const TOKEN = 'jeton-du-lancement'
const PORT = 4321
const HOST = `127.0.0.1:${PORT}`
const AUTH = `Bearer ${TOKEN}`

const RULES: ApiAccessRules = {
  isAuthorized: createTokenCheck(TOKEN),
  allowedHosts: loopbackHosts(PORT),
  publicPrefixes: ['/docs'],
}

describe('loopbackHosts', () => {
  it('accepte 127.0.0.1 et localhost sur le port du serveur', () => {
    expect([...loopbackHosts(PORT)]).toEqual([`127.0.0.1:${PORT}`, `localhost:${PORT}`])
  })
})

describe('checkApiAccess', () => {
  it('laisse passer le bon jeton sur un hôte de la machine', () => {
    expect(
      checkApiAccess({ method: 'GET', route: '/tasks', headers: { host: HOST, authorization: AUTH } }, RULES),
    ).toBe(null)
    expect(
      checkApiAccess(
        { method: 'GET', route: '/tasks', headers: { host: `LOCALHOST:${PORT}`, authorization: AUTH } },
        RULES,
      ),
    ).toBe(null)
  })

  it('refuse un jeton absent ou faux (401)', () => {
    const missing = checkApiAccess({ method: 'GET', route: '/tasks', headers: { host: HOST } }, RULES)
    expect(missing).toEqual({ statusCode: 401, error: 'Missing or invalid token.' })

    for (const authorization of ['Bearer autre-jeton', TOKEN, `Basic ${TOKEN}`, 'Bearer ']) {
      expect(checkApiAccess({ method: 'GET', route: '/tasks', headers: { host: HOST, authorization } }, RULES)).toEqual(
        missing,
      )
    }
  })

  it('refuse un hôte étranger avant le jeton (403)', () => {
    for (const host of ['evil.example', `evil.example:${PORT}`, '127.0.0.1:80', `[::1]:${PORT}`, '', undefined]) {
      expect(checkApiAccess({ method: 'GET', route: '/tasks', headers: { host, authorization: AUTH } }, RULES)).toEqual(
        {
          statusCode: 403,
          error: 'Invalid host.',
        },
      )
    }
  })

  it('laisse passer sans jeton une requête CORS préalable, pas un autre OPTIONS', () => {
    const preflight = { host: HOST, 'access-control-request-method': 'POST' }
    expect(checkApiAccess({ method: 'OPTIONS', route: '/tasks', headers: preflight }, RULES)).toBe(null)
    expect(checkApiAccess({ method: 'OPTIONS', route: '/tasks', headers: { host: HOST } }, RULES)?.statusCode).toBe(401)
    // L'hôte reste contrôlé
    expect(
      checkApiAccess({ method: 'OPTIONS', route: '/tasks', headers: { ...preflight, host: 'evil.example' } }, RULES)
        ?.statusCode,
    ).toBe(403)
  })

  it('sert sans jeton les seules routes publiques', () => {
    const headers = { host: HOST }
    expect(checkApiAccess({ method: 'GET', route: '/docs', headers }, RULES)).toBe(null)
    expect(checkApiAccess({ method: 'GET', route: '/docs/static/*', headers }, RULES)).toBe(null)
    expect(checkApiAccess({ method: 'GET', route: '/docsx', headers }, RULES)?.statusCode).toBe(401)
    expect(checkApiAccess({ method: 'GET', route: undefined, headers }, RULES)?.statusCode).toBe(401)
    expect(
      checkApiAccess({ method: 'GET', route: '/docs', headers }, { ...RULES, publicPrefixes: [] })?.statusCode,
    ).toBe(401)
  })
})

describe('registerApiAccess', () => {
  let fastify: FastifyInstance
  let handled = 0

  /** Serveur avec une route privée et une route publique, port fixé. */
  async function server(port = PORT) {
    fastify = Fastify()
    await fastify.register(fastifyCors, { origin: true })
    const access = registerApiAccess(fastify, { token: TOKEN, publicPrefixes: ['/docs'] })
    fastify.get('/tasks', async () => {
      handled++
      return { ok: true }
    })
    fastify.post('/tasks', async (request) => {
      handled++
      return request.body
    })
    fastify.get('/docs', async () => 'documentation')
    access.setPort(port)
    await fastify.ready()
  }

  afterEach(async () => {
    handled = 0
    await fastify?.close()
  })

  it('répond 401 sans jeton, sans atteindre la route ni lire le corps', async () => {
    await server()
    const res = await fastify.inject({
      method: 'POST',
      url: '/tasks',
      headers: { host: HOST, 'content-type': 'application/json' },
      payload: '{pas du json',
    })
    expect(res.statusCode).toBe(401)
    expect(res.headers['www-authenticate']).toBe('Bearer')
    expect(res.json()).toEqual({ error: 'Missing or invalid token.' })
    expect(handled).toBe(0)
  })

  it('répond 403 à un hôte étranger', async () => {
    await server()
    const res = await fastify.inject({ url: '/tasks', headers: { host: 'evil.example', authorization: AUTH } })
    expect(res.statusCode).toBe(403)
    expect(res.json()).toEqual({ error: 'Invalid host.' })
    expect(handled).toBe(0)
  })

  it('sert la route avec le jeton et un hôte de la machine', async () => {
    await server()
    const res = await fastify.inject({ url: '/tasks', headers: { host: `localhost:${PORT}`, authorization: AUTH } })
    expect(res.statusCode).toBe(200)
    expect(handled).toBe(1)
  })

  it("refuse tout hôte tant que le port n'est pas connu", async () => {
    fastify = Fastify()
    registerApiAccess(fastify, { token: TOKEN })
    fastify.get('/tasks', async () => ({ ok: true }))
    await fastify.ready()
    const res = await fastify.inject({ url: '/tasks', headers: { host: HOST, authorization: AUTH } })
    expect(res.statusCode).toBe(403)
  })

  it('sert sans jeton la route publique et la requête CORS préalable', async () => {
    await server()
    expect((await fastify.inject({ url: '/docs', headers: { host: HOST } })).statusCode).toBe(200)

    const preflight = await fastify.inject({
      method: 'OPTIONS',
      url: '/tasks',
      headers: { host: HOST, origin: 'http://localhost:5173', 'access-control-request-method': 'GET' },
    })
    expect(preflight.statusCode).toBe(204)
    expect(handled).toBe(0)
  })

  it("laisse passer les appels par inject() de l'accès MCP avec le jeton et l'hôte", async () => {
    await server()
    const api = injectApi(fastify, { headers: { authorization: AUTH, host: HOST } })
    expect(await api.get('/tasks')).toEqual({ ok: true })

    // Sans en-têtes, inject() pose Host: localhost:80, refusé
    await expect(injectApi(fastify).get('/tasks')).rejects.toMatchObject({ status: 403 })
  })
})
