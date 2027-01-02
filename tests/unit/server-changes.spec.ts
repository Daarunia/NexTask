import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import type { AddressInfo } from 'node:net'
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { prisma } from '@core/server/prismaClient'
import { CHANGE_EVENT, CLIENT_ID_HEADER, EVENTS_PATH } from '@core/shared/api.constants'
import { MCP_PATH } from '@core/shared/mcp.constants'
import { createServerApp } from '../../src/server/app'
import { openChangeStream } from '@core/client/changeStream'

/**
 * Changements diffusés par le serveur autonome (src/server/changes.ts) et suivis
 * par ses clients (src/core/client/changeStream.ts), sur un port local. Accès
 * MCP du serveur compris, dont les écritures avertissent tous les clients.
 */

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nextask-changes-'))
const TOKEN = 'change-'.repeat(6)

let app: FastifyInstance
let url = ''
const closers: (() => void)[] = []

beforeAll(async () => {
  app = await createServerApp({
    token: TOKEN,
    dataDir: path.join(tmp, 'data'),
    host: '127.0.0.1',
    port: 0,
    locale: 'fr',
    corsOrigins: [],
    mcp: true,
    test: false,
  })
  await app.listen({ port: 0, host: '127.0.0.1' })
  url = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`
})

afterEach(() => {
  for (const close of closers.splice(0)) close()
})

afterAll(async () => {
  await app?.close()
  await prisma.$disconnect()
  fs.rmSync(tmp, { recursive: true, force: true })
})

/** Suit les changements comme le client `id`, le flux étant ouvert au retour. */
async function follow(id: string, token = TOKEN) {
  const listeners = { onChange: vi.fn(), onReconnect: vi.fn(), onUnauthorized: vi.fn() }
  const headers = { authorization: `Bearer ${token}`, [CLIENT_ID_HEADER]: id }
  closers.push(openChangeStream({ url, headers, retryMinMs: 20, ...listeners }))
  // Une écriture anonyme avertit tout le monde : le premier événement prouve le flux ouvert
  if (token === TOKEN) {
    await vi.waitFor(async () => {
      await write(null)
      expect(listeners.onChange).toHaveBeenCalled()
    })
    await new Promise((resolve) => setTimeout(resolve, 100))
    listeners.onChange.mockClear()
  }
  return listeners
}

/** Ajoute une tâche au nom d'un client, ou sans identifiant. */
async function write(id: string | null) {
  const response = await fetch(`${url}/tasks/quick-add`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${TOKEN}`,
      'content-type': 'application/json',
      ...(id ? { [CLIENT_ID_HEADER]: id } : {}),
    },
    body: JSON.stringify({ title: 'Tâche' }),
  })
  expect(response.ok).toBe(true)
}

describe('changements en direct', () => {
  test('un client est averti des écritures des autres, pas des siennes', async () => {
    const first = await follow('premier')
    const second = await follow('second')
    first.onChange.mockClear()

    await write('premier')
    await vi.waitFor(() => expect(second.onChange).toHaveBeenCalledTimes(1))
    expect(first.onChange).not.toHaveBeenCalled()
  })

  test('lectures et rappels réclamés ne préviennent personne', async () => {
    const client = await follow('lecteur')
    const headers = { authorization: `Bearer ${TOKEN}`, [CLIENT_ID_HEADER]: 'autre' }
    await fetch(`${url}/boards`, { headers })
    await fetch(`${url}/reminders/claim`, { method: 'POST', headers })

    // L'écriture suivante arrive seule
    await write('autre')
    await vi.waitFor(() => expect(client.onChange).toHaveBeenCalled())
    expect(client.onChange).toHaveBeenCalledTimes(1)
  })

  test('jeton refusé : signalé, sans nouvel essai', async () => {
    const client = await follow('intrus', `${TOKEN}x`)
    await vi.waitFor(() => expect(client.onUnauthorized).toHaveBeenCalledTimes(1))
    expect((await fetch(`${url}${EVENTS_PATH}`)).status).toBe(401)
  })
})

describe('reprise du flux', () => {
  /** Faux serveur dont chaque requête sur le flux est confiée à `answer`, numérotée depuis 1. */
  async function fakeStream(answer: (res: http.ServerResponse, request: number) => void) {
    let requests = 0
    const server = http.createServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      answer(res, ++requests)
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    closers.push(() => {
      server.closeAllConnections()
      server.close()
    })
    return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, count: () => requests }
  }

  test('un flux silencieux est rouvert, et la reprise signalée', async () => {
    const fake = await fakeStream((res) => res.write(': ouvert\n\n'))
    const onReconnect = vi.fn()
    closers.push(
      openChangeStream({
        url: fake.url,
        headers: {},
        retryMinMs: 20,
        idleTimeoutMs: 100,
        onChange: vi.fn(),
        onReconnect,
        onUnauthorized: vi.fn(),
      }),
    )
    await vi.waitFor(() => expect(onReconnect).toHaveBeenCalled())
    expect(fake.count()).toBeGreaterThan(1)
  })

  test('chaque réception relance le délai de silence, un événement coupé en deux est reconnu', async () => {
    const timers: NodeJS.Timeout[] = []
    const fake = await fakeStream((res) => {
      timers.push(setInterval(() => res.write(': ping\n\n'), 100))
      // Après plus longtemps que le délai de silence, en deux morceaux
      timers.push(setTimeout(() => res.write(`event: ${CHANGE_EVENT}\nda`), 1250))
      timers.push(setTimeout(() => res.write('ta: {}\n\n'), 1270))
    })
    closers.push(() => timers.forEach((timer) => clearInterval(timer)))
    const onChange = vi.fn()
    closers.push(
      openChangeStream({
        url: fake.url,
        headers: {},
        idleTimeoutMs: 800,
        onChange,
        onReconnect: vi.fn(),
        onUnauthorized: vi.fn(),
      }),
    )
    await vi.waitFor(() => expect(onChange).toHaveBeenCalledTimes(1), 4000)
    expect(fake.count()).toBe(1)
  })
})

describe('accès MCP', () => {
  /** Appel JSON-RPC à l'endpoint MCP. */
  function rpc(body: object, token = TOKEN) {
    return fetch(`${url}${MCP_PATH}`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, ...body }),
    })
  }

  test('exige le jeton du serveur', async () => {
    expect((await rpc({ method: 'tools/list' }, 'mauvais')).status).toBe(401)
  })

  test('une capture ajoute la tâche et avertit les clients', async () => {
    const client = await follow('spectateur')
    const response = await rpc({
      method: 'tools/call',
      params: { name: 'capture', arguments: { text: 'Idée de l’assistant' } },
    })
    expect(response.status).toBe(200)
    expect(await prisma.task.count({ where: { title: 'Idée de l’assistant' } })).toBe(1)
    await vi.waitFor(() => expect(client.onChange).toHaveBeenCalled())
  })
})

// En dernier : le serveur s'arrête
test('un flux ouvert ne retient pas l’arrêt du serveur, le client réessaie ensuite', async () => {
  await follow('dernier')
  const started = Date.now()
  await app.close()
  expect(Date.now() - started).toBeLessThan(5000)
})
