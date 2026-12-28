// Publie une release manuelle : pose le tag vX.Y.Z sur origin/main, une fois fusionnée la PR
// qui porte le commit « chore: release X.Y.Z » (npm run release). Le push du tag lance
// release.yml, qui teste ce commit puis publie l'installateur.
//
// Usage — node scripts/tag-release.ts [--yes]

import { askYesNo, git, run, tagExists } from './private/cli.ts'

// Constantes
const MAIN_REF = 'origin/main'

async function main() {
  run(['fetch', 'origin', 'main', '--tags'])

  const { version } = JSON.parse(git(['show', `${MAIN_REF}:package.json`]))
  const tagName = `v${version}`
  const commit = git(['log', '-1', '--format=%h %s', MAIN_REF])

  if (tagExists(tagName)) {
    console.error(
      `Le tag ${tagName} existe déjà : rien de nouveau à publier sur main. Version suivante — npm run release`,
    )
    process.exit(1)
  }

  const shouldTag = await askYesNo(`\nPoser et pousser ${tagName} sur ${MAIN_REF} (${commit}) ?`)
  if (!shouldTag) {
    console.log('\nRien posé.')
    return
  }

  run(['tag', tagName, MAIN_REF])
  try {
    run(['push', 'origin', `refs/tags/${tagName}`])
  } catch (err) {
    // Sans quoi le tag local ferait croire la version publiée au prochain lancement
    run(['tag', '-d', tagName])
    throw err
  }
  console.log(`\n${tagName} poussé : release.yml lance les tests, puis publie la release.`)
}

try {
  await main()
} catch (err) {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
}
