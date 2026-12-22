import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import {
  afterAllWindowsClosed,
  createWindowRelease,
  launchWindowMode,
  RELEASE_DELAY_MS,
  RELEASE_RETRY_MS,
  routeFromUrl,
} from '../../src/main/system/windowRelease.helper'

/**
 * Libération de la fenêtre principale masquée dans la zone de notification :
 * quand elle a lieu, quand elle est annulée ou repoussée, et ce que devient
 * l'app sans fenêtre.
 */

describe('createWindowRelease', () => {
  let releasable: boolean
  let isIdle: ReturnType<typeof vi.fn<() => Promise<boolean>>>
  let release: ReturnType<typeof vi.fn<() => void>>

  beforeEach(() => {
    vi.useFakeTimers()
    releasable = true
    isIdle = vi.fn<() => Promise<boolean>>(async () => true)
    release = vi.fn<() => void>()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const create = () => createWindowRelease({ isReleasable: () => releasable, isIdle, release })

  test('libère la fenêtre après le délai, une seule fois', async () => {
    create().schedule()

    await vi.advanceTimersByTimeAsync(RELEASE_DELAY_MS - 1)
    expect(isIdle).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(1)
    expect(release).toHaveBeenCalledOnce()

    await vi.advanceTimersByTimeAsync(RELEASE_RETRY_MS * 3)
    expect(release).toHaveBeenCalledOnce()
  })

  test('ne fait rien si la fenêtre est rouverte avant le délai', async () => {
    const windowRelease = create()
    windowRelease.schedule()
    await vi.advanceTimersByTimeAsync(RELEASE_DELAY_MS / 2)
    windowRelease.cancel()

    await vi.advanceTimersByTimeAsync(RELEASE_DELAY_MS + RELEASE_RETRY_MS)
    expect(isIdle).not.toHaveBeenCalled()
    expect(release).not.toHaveBeenCalled()
  })

  test('ignore une réponse arrivée après la réouverture, même refermée depuis', async () => {
    let answer: (idle: boolean) => void = () => {}
    isIdle.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)))
    const windowRelease = create()
    windowRelease.schedule()
    await vi.advanceTimersByTimeAsync(RELEASE_DELAY_MS)

    // Rouverte puis masquée de nouveau : le délai repart de zéro
    windowRelease.cancel()
    windowRelease.schedule()
    answer(true)
    await vi.advanceTimersByTimeAsync(RELEASE_DELAY_MS - 1)
    expect(release).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(1)
    expect(release).toHaveBeenCalledOnce()
  })

  test('garde la fenêtre tant qu’une saisie est en cours, puis réessaie', async () => {
    isIdle.mockResolvedValueOnce(false).mockRejectedValueOnce(new Error('page bloquée'))
    create().schedule()

    await vi.advanceTimersByTimeAsync(RELEASE_DELAY_MS + RELEASE_RETRY_MS)
    expect(isIdle).toHaveBeenCalledTimes(2)
    expect(release).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(RELEASE_RETRY_MS)
    expect(release).toHaveBeenCalledOnce()
  })

  test('ne libère pas une fenêtre visible, sans icône ou d’une app qui quitte', async () => {
    releasable = false
    create().schedule()
    await vi.advanceTimersByTimeAsync(RELEASE_DELAY_MS)
    expect(isIdle).not.toHaveBeenCalled()

    // Devenu impossible pendant la question au renderer
    releasable = true
    isIdle.mockImplementationOnce(async () => {
      releasable = false
      return true
    })
    create().schedule()
    await vi.advanceTimersByTimeAsync(RELEASE_DELAY_MS)
    expect(isIdle).toHaveBeenCalledOnce()
    expect(release).not.toHaveBeenCalled()
  })
})

describe('afterAllWindowsClosed', () => {
  test('continue en arrière-plan tant que l’icône permet de rouvrir la fenêtre', () => {
    expect(afterAllWindowsClosed(true, 'win32')).toBe('keep')
    expect(afterAllWindowsClosed(true, 'darwin')).toBe('keep')
  })

  test('quitte sans icône, sauf sous macOS où le Dock rouvre l’app', () => {
    expect(afterAllWindowsClosed(false, 'win32')).toBe('quit')
    expect(afterAllWindowsClosed(false, 'linux')).toBe('quit')
    expect(afterAllWindowsClosed(false, 'darwin')).toBe('stop')
  })
})

describe('launchWindowMode', () => {
  test('ouvre la fenêtre à un lancement normal', () => {
    expect(launchWindowMode(false, true, false)).toBe('shown')
    expect(launchWindowMode(false, false, false)).toBe('shown')
  })

  test('ne crée pas la fenêtre d’un lancement réduit, sauf demande pendant le démarrage', () => {
    expect(launchWindowMode(true, true, false)).toBe('none')
    expect(launchWindowMode(true, true, true)).toBe('shown')
  })

  test('réduit la fenêtre dans la barre des tâches sans icône pour la rouvrir', () => {
    expect(launchWindowMode(true, false, false)).toBe('minimized')
  })
})

describe('routeFromUrl', () => {
  test.each([
    ['file:///C:/app/renderer/index.html#/notes/3', '/notes/3'],
    ['http://localhost:8080/#/settings', '/settings'],
    ['file:///C:/app/renderer/index.html', '/'],
    ['file:///C:/app/renderer/index.html#', '/'],
    ['', '/'],
  ])('%s', (url, route) => {
    expect(routeFromUrl(url)).toBe(route)
  })
})
