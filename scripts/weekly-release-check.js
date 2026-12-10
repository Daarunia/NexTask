// Décide de la release hebdomadaire (cf. .github/workflows/weekly-release.yml) : une release
// patch n'est faite que si tous les commits depuis la dernière release sont des montées de
// version de dépendances. Affiche la décision, et l'écrit dans GITHUB_OUTPUT (release=true|false)
// quand le script tourne dans GitHub Actions.
//
// Usage — node scripts/weekly-release-check.js [ref]  (HEAD par défaut)

import { appendFileSync } from 'node:fs'
import { dependencyReleaseDecision, unreleasedCommits } from './private/releaseCommits.js'

function main() {
  const ref = process.argv[2] ?? 'HEAD'
  const { prevTag, commits } = unreleasedCommits(ref)
  const decision = dependencyReleaseDecision(commits.map((commit) => commit.subject))

  console.log(`Depuis ${prevTag ?? 'le début'} — ${decision.reason}`)
  console.log(decision.release ? 'Release patch à faire.' : 'Pas de release automatique.')

  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `release=${decision.release}\n`)
}

try {
  main()
} catch (err) {
  console.error(err.message)
  process.exit(1)
}
