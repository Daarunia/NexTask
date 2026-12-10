import { describe, expect, it } from 'vitest'
import { dependencyReleaseDecision } from '../../scripts/private/releaseCommits.js'

/**
 * Tests unitaires de la décision de release hebdomadaire : une release patch
 * seulement quand tous les commits à publier sont des montées de version.
 */
describe('dependencyReleaseDecision', () => {
  it('ne publie rien sans commit depuis la dernière release', () => {
    expect(dependencyReleaseDecision([]).release).toBe(false)
  })

  it('publie des montées de version npm et des actions GitHub', () => {
    const decision = dependencyReleaseDecision([
      'chore(deps): bump the minor-and-patch group with 3 updates (#173)',
      'chore(deps): bump electron from 45.6.1 to 45.6.2 in the electron group (#172)',
      'ci: bump actions/checkout from 6 to 7 (#150)',
    ])
    expect(decision).toMatchObject({ release: true })
  })

  it('laisse une feature ou un correctif à une release manuelle', () => {
    const decision = dependencyReleaseDecision([
      'chore(deps): bump the minor-and-patch group with 3 updates (#173)',
      'feat(settings): search the settings page',
    ])
    expect(decision.release).toBe(false)
    expect(decision.reason).toContain('feat(settings): search the settings page')
  })

  it('ne prend pas une montée de version faite à la main pour un bump Dependabot', () => {
    expect(dependencyReleaseDecision(['chore(deps): override vulnerable transitive dependencies']).release).toBe(false)
  })
})
