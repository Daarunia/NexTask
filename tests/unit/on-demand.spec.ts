import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { effectScope, nextTick, ref, type Component, type EffectScope } from 'vue'

/**
 * Tests unitaires du chargement à la demande d'un composant
 * (utils/onDemand.helper) : rien avant la première demande, un seul chargement
 * ensuite, et une demande retirée puis réessayable après un échec.
 */

vi.mock('../../src/renderer/utils/logger', () => ({ getLogger: () => ({ error: vi.fn() }) }))

const { useOnDemandComponent } = await import('../../src/renderer/utils/onDemand.helper')

const Dialog: Component = { name: 'Dialog' }

/** Laisse passer le watcher puis le chargement. */
async function settle() {
  await nextTick()
  await new Promise((resolve) => setTimeout(resolve))
}

describe('useOnDemandComponent', () => {
  const load = vi.fn<() => Promise<{ default: Component }>>()
  const requested = ref(false)
  let scope: EffectScope

  beforeEach(() => {
    scope = effectScope()
    load.mockReset().mockResolvedValue({ default: Dialog })
    requested.value = false
  })

  afterEach(() => scope.stop())

  /** Installe le chargement, comme le setup d'un composant. */
  function install() {
    return scope.run(() =>
      useOnDemandComponent(
        () => requested.value,
        load,
        () => (requested.value = false),
      ),
    )!
  }

  test('rien n’est chargé avant la première demande', async () => {
    const component = install()
    await settle()

    expect(load).not.toHaveBeenCalled()
    expect(component.value).toBeNull()
  })

  test('chargé à la première demande, puis gardé', async () => {
    const component = install()
    for (const value of [true, false, true]) {
      requested.value = value
      await settle()
      expect(component.value).toBe(Dialog)
    }

    expect(load).toHaveBeenCalledOnce()
  })

  test('chargé tout de suite si la demande précède le montage', async () => {
    requested.value = true
    const component = install()
    await settle()

    expect(component.value).toBe(Dialog)
  })

  test('échec : la demande est retirée, la suivante réessaie', async () => {
    load.mockRejectedValueOnce(new Error('illisible'))
    const component = install()

    requested.value = true
    await settle()
    expect(component.value).toBeNull()
    expect(requested.value).toBe(false)

    requested.value = true
    await settle()
    expect(component.value).toBe(Dialog)
  })
})
