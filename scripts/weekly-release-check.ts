// Décide de la release hebdomadaire (cf. .github/workflows/weekly-release.yml) : une release
// patch n'est faite que si tous les commits arrivés depuis la dernière release sont des montées
// de version de dépendances. Affiche la décision, et l'écrit dans GITHUB_OUTPUT (release=true|false)
// quand le script tourne dans GitHub Actions.
//
// La dernière release est cherchée parmi ce qu'atteint ref, et non par numéro de version comme
// pour les notes : le tag de version le plus élevé atteignable (celui de ref compris), puis le
// dernier commit « chore: release X.Y.Z », qui compte même si son tag a été supprimé ou n'est
// pas encore posé. Deux lancements sur le même main ne publient donc jamais deux releases.
//
// Usage — node scripts/weekly-release-check.ts [ref]  (HEAD par défaut)

import { appendFileSync } from 'node:fs'
import { VERSION_TAG, git, weeklyReleaseDecision } from './private/releaseCommits.ts'

// Liste les lignes non vides d'une sortie git.
function lines(output: string): string[] {
  return output ? output.split('\n') : []
}

function main() {
  const ref = process.argv[2] ?? 'HEAD'
  const baseTag = lines(git(['tag', '--merged', ref, '--sort=-v:refname'])).find((tag) => VERSION_TAG.test(tag))

  const decision = weeklyReleaseDecision({
    // Ordre topologique : un commit arrivé après un commit de release est listé avant lui
    subjects: lines(git(['log', '--no-merges', '--topo-order', '--format=%s', baseTag ? `${baseTag}..${ref}` : ref])),
    headSubject: git(['log', '-1', '--format=%s', ref]),
    headTags: lines(git(['tag', '--points-at', ref])),
  })

  console.log(`Depuis ${baseTag ?? 'le début'} — ${decision.reason}`)
  console.log(decision.release ? 'Release patch à faire.' : 'Pas de release automatique.')

  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `release=${decision.release}\n`)
}

try {
  main()
} catch (err) {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
}
