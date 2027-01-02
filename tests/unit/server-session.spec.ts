import { beforeEach, describe, expect, test, vi } from 'vitest'
import type { ServerStatus } from '@core/shared/edition.constants'
import { createServerSession, type SessionHost } from '@core/client/serverSession'

/**
 * Session d'un client sur son serveur, commune à NexTask Client et à l'app
 * Android. La vérification du serveur et le flux ont leurs propres tests
 * (server-check, server-changes) : ils sont remplacés ici.
 */

interface StreamOptions {
  url: string
  headers: Record<string, string>
  onChange: () => void
  onReconnect: () => void
  onUnauthorized: () => void
}

const fakes = vi.hoisted(() => ({
  check: vi.fn<(url: string, token: string) => Promise<ServerStatus>>(),
  close: vi.fn(),
  streams: [] as StreamOptions[],
}))

vi.mock('@core/client/serverCheck', () => ({ checkServer: fakes.check }))
vi.mock('@core/client/changeStream', () => ({
  openChangeStream: (options: StreamOptions) => {
    fakes.streams.push(options)
    return fakes.close
  },
}))

const URL = 'https://nextask.example'
const SAVED = { url: URL, token: 'jeton' }

function setup(options: Partial<SessionHost> = {}) {
  const host = {
    clientId: 'client-1',
    save: vi.fn(),
    forgetToken: vi.fn(),
    dataChanged: vi.fn(),
    reload: vi.fn(),
    ...options,
  }
  return { host, session: createServerSession(host) }
}

beforeEach(() => {
  vi.clearAllMocks()
  fakes.streams.length = 0
  fakes.check.mockResolvedValue('connected')
})

describe('ouverture', () => {
  test('sans serveur enregistré : écran de connexion, sans appel', async () => {
    const { session } = setup()
    expect(await session.open({ url: null, token: null })).toBe('missing')
    expect(session.info()).toMatchObject({ url: '', authorization: null, status: 'missing' })
    expect(fakes.check).not.toHaveBeenCalled()
  })

  test('serveur enregistré : connecté, et suivi en direct avec son jeton', async () => {
    const { session } = setup()
    expect(await session.open(SAVED)).toBe('connected')
    expect(session.info()).toMatchObject({ url: URL, authorization: 'Bearer jeton' })
    expect(fakes.streams).toHaveLength(1)
    expect(fakes.streams[0].headers.authorization).toBe('Bearer jeton')
  })

  test('serveur injoignable : pas de flux', async () => {
    fakes.check.mockResolvedValue('unreachable')
    const { session } = setup()
    expect(await session.open(SAVED)).toBe('unreachable')
    expect(fakes.streams).toHaveLength(0)
  })
})

describe('connexion', () => {
  test('enregistre le serveur puis recharge l’interface', async () => {
    const { host, session } = setup()
    expect(await session.connect(`${URL}/`, '  jeton ')).toEqual({ status: 'connected', url: URL })
    expect(host.save).toHaveBeenCalledWith({ url: URL, token: 'jeton' })
    expect(host.reload).toHaveBeenCalledOnce()
  })

  test.each([
    ['', 'jeton', 'invalid'],
    [URL, '  ', 'unauthorized'],
  ])('« %s » avec le jeton « %s » : %s, sans appel', async (url, token, status) => {
    const { session } = setup()
    expect((await session.connect(url, token)).status).toBe(status)
    expect(fakes.check).not.toHaveBeenCalled()
  })

  test('jeton refusé : rien n’est enregistré', async () => {
    fakes.check.mockResolvedValue('unauthorized')
    const { host, session } = setup()
    expect((await session.connect(URL, 'faux')).status).toBe('unauthorized')
    expect(host.save).not.toHaveBeenCalled()
    expect(host.reload).not.toHaveBeenCalled()
  })

  test('https exigé : une adresse en http est refusée avant d’envoyer le jeton', async () => {
    const { session } = setup({ httpsOnly: true })
    expect((await session.connect('http://192.168.1.10:3000', 'jeton')).status).toBe('insecure')
    expect(await session.open({ url: 'http://192.168.1.10:3000', token: 'jeton' })).toBe('insecure')
    expect(fakes.check).not.toHaveBeenCalled()
  })

  test('déconnexion : jeton oublié, adresse gardée, flux fermé', async () => {
    const { host, session } = setup()
    await session.open(SAVED)
    await session.disconnect()
    expect(host.forgetToken).toHaveBeenCalledOnce()
    expect(fakes.close).toHaveBeenCalledOnce()
    expect(session.info()).toMatchObject({ url: URL, authorization: null, status: 'missing' })
  })
})

describe('suivi des changements', () => {
  test('arrière-plan puis retour : flux fermé, rouvert, données relues', async () => {
    const { host, session } = setup()
    await session.open(SAVED)
    session.pause()
    expect(fakes.close).toHaveBeenCalledOnce()
    session.resume()
    expect(fakes.streams).toHaveLength(2)
    expect(host.dataChanged).toHaveBeenCalledOnce()
  })

  test('retour sans connexion : rien à relire', async () => {
    const { host, session } = setup()
    await session.open({ url: null, token: null })
    session.resume()
    expect(host.dataChanged).not.toHaveBeenCalled()
  })

  test('jeton refusé par le flux : retour à l’écran de connexion', async () => {
    const { host, session } = setup()
    await session.open(SAVED)
    fakes.streams[0].onUnauthorized()
    expect(session.info().status).toBe('unauthorized')
    expect(host.reload).toHaveBeenCalledOnce()
  })

  test('serveur revenu incompatible après une coupure : interface rechargée', async () => {
    const { host, session } = setup()
    await session.open(SAVED)
    fakes.check.mockResolvedValue('incompatible' as ServerStatus)
    fakes.streams[0].onReconnect()
    await vi.waitFor(() => expect(host.reload).toHaveBeenCalledOnce())
    expect(host.dataChanged).not.toHaveBeenCalled()
  })

  test('serveur revenu : données relues sans recharger', async () => {
    const { host, session } = setup()
    await session.open(SAVED)
    fakes.streams[0].onReconnect()
    await vi.waitFor(() => expect(host.dataChanged).toHaveBeenCalledOnce())
    expect(host.reload).not.toHaveBeenCalled()
  })
})
