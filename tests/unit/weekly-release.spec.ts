import { describe, expect, it } from 'vitest'
import { dependencyReleaseDecision, weeklyReleaseDecision } from '../../scripts/private/releaseCommits.ts'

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

/**
 * Tests unitaires de la décision hebdomadaire complète : seuls comptent les commits arrivés
 * depuis la dernière release atteignable depuis HEAD (tag de version ou commit de release).
 */
describe('weeklyReleaseDecision', () => {
  const bumps = [
    'chore(deps): bump the minor-and-patch group with 5 updates (#190)',
    'chore(deps): bump the minor-and-patch group with 2 updates (#189)',
  ]

  it('ne publie rien quand HEAD porte déjà un tag de version', () => {
    // Cron en retard après un lancement manuel : HEAD = chore: release 1.16.1, tagué v1.16.1
    const decision = weeklyReleaseDecision({
      subjects: [],
      headSubject: 'chore: release 1.16.1',
      headTags: ['v1.16.1'],
    })
    expect(decision.release).toBe(false)
    expect(decision.reason).toContain('v1.16.1')
  })

  it('ne publie rien quand HEAD est un commit de release sans tag', () => {
    // Tag supprimé ou pas encore posé : le dernier tag atteignable est plus ancien
    const decision = weeklyReleaseDecision({
      subjects: ['chore: release 1.16.1', ...bumps],
      headSubject: 'chore: release 1.16.1',
      headTags: [],
    })
    expect(decision.release).toBe(false)
  })

  it('ne publie rien quand le dernier commit de release suit tous les autres', () => {
    // HEAD = merge de la PR de release de develop, tag pas encore posé par release:tag
    const decision = weeklyReleaseDecision({
      subjects: ['chore: release 1.16.0', 'refactor: fix the open SonarQube issues', ...bumps],
      headSubject: 'Merge pull request #188 from Daarunia/develop',
      headTags: [],
    })
    expect(decision.release).toBe(false)
  })

  it('publie les bumps arrivés après un commit de release, sans ceux d’avant', () => {
    const decision = weeklyReleaseDecision({
      subjects: [...bumps, 'chore: release 1.16.1', 'feat(settings): search the settings page'],
      headSubject: bumps[0],
      headTags: [],
    })
    expect(decision).toEqual({ release: true, reason: '2 montée(s) de version de dépendances à publier.' })
  })

  it('publie les bumps depuis le dernier tag quand aucun commit de release ne suit', () => {
    expect(weeklyReleaseDecision({ subjects: bumps, headSubject: bumps[0], headTags: [] }).release).toBe(true)
  })

  it('ne publie rien sans commit depuis la dernière release', () => {
    const decision = weeklyReleaseDecision({
      subjects: [],
      headSubject: 'Merge pull request #188 from Daarunia/develop',
      headTags: ['some-other-tag'],
    })
    expect(decision.release).toBe(false)
  })

  it('laisse une feature arrivée après la dernière release à une release manuelle', () => {
    const decision = weeklyReleaseDecision({
      subjects: ['feat(board): drag cards', ...bumps, 'chore: release 1.16.1'],
      headSubject: 'feat(board): drag cards',
      headTags: [],
    })
    expect(decision.release).toBe(false)
  })
})
