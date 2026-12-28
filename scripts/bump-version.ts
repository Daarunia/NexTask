// Incrémente la version du projet (package.json, lue aussi par la doc Swagger, et
// package-lock.json) et commite « chore: release X.Y.Z ».
//
// Release manuelle (sans --tag) : depuis develop, commit poussé sur la branche, sans tag. Le tag
// se pose sur main une fois la PR fusionnée (npm run release:tag), et release.yml ne publie
// qu'après les tests : jamais de version publiée depuis un commit absent de main ni testé.
//
// Release hebdomadaire (--tag, en CI) : depuis main, commit et tag vX.Y.Z poussés ensemble.
// Avec --yes, répond oui à chaque question.
//
// Une version mineure ou majeure doit être expliquée dans les notes de version du site (section {#next}
// de docs/changelog.md et docs/fr/changelog.md), qui reçoivent ici son numéro et sa date.
//
// Usage — node scripts/bump-version.ts <major|minor|patch> [--tag] [--yes]

import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { askYesNo, git, run, tagExists } from './private/cli.ts'
import { ROOT } from './private/paths.ts'
import { RELEASE_NOTES, stampNextRelease } from './private/releaseNotes.ts'

// Constantes
const PACKAGE_JSON_PATH = path.join(ROOT, 'package.json')
const PACKAGE_LOCK_PATH = path.join(ROOT, 'package-lock.json')
const BUMP_TYPES = ['major', 'minor', 'patch'] as const
type BumpType = (typeof BUMP_TYPES)[number]
const MAIN_BRANCH = 'main'
// Commit et tag poussés ensemble, réservé à main (release hebdomadaire)
const WITH_TAG = process.argv.includes('--tag')

// Calcule la version suivante (X.Y.Z) selon le type d'incrément.
function nextVersion(current: string, type: BumpType): string {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(current)
  if (!match) throw new Error(`Version actuelle invalide dans package.json — "${current}"`)

  let [major, minor, patch] = match.slice(1).map(Number)

  if (type === 'major') {
    major += 1
    minor = 0
    patch = 0
  } else if (type === 'minor') {
    minor += 1
    patch = 0
  } else {
    patch += 1
  }

  return `${major}.${minor}.${patch}`
}

// ---- Fichiers ----

// Remplace une occurrence unique d'un motif dans un fichier, ou lève une erreur.
function replaceOnce(filePath: string, pattern: RegExp, replacement: string) {
  const content = readFileSync(filePath, 'utf8')
  const matches = content.match(new RegExp(pattern, 'g'))

  if (matches?.length !== 1) {
    throw new Error(`Motif introuvable (ou ambigu, ${matches?.length ?? 0} occurrence(s)) dans ${filePath}`)
  }

  writeFileSync(filePath, content.replace(pattern, replacement))
}

// Reporte la version dans package-lock.json (racine et paquet ""), comme le ferait
// npm install, sans réinstaller les dépendances ni recompiler les modules natifs.
// Même mise en forme que npm (indentation de 2, retour à la ligne final).
function syncLockVersion(version: string) {
  const lock = JSON.parse(readFileSync(PACKAGE_LOCK_PATH, 'utf8'))
  if (!lock.packages?.['']) throw new Error(`Paquet racine introuvable dans ${PACKAGE_LOCK_PATH}`)

  lock.version = version
  lock.packages[''].version = version
  writeFileSync(PACKAGE_LOCK_PATH, `${JSON.stringify(lock, null, 2)}\n`)
}

// ---- Git ----

// Vérifie, avant de toucher aux fichiers, que la release partira d'une base à jour : main
// entièrement contenue dans la branche (sans quoi une release hebdomadaire de main manquerait,
// et sa version serait proposée une seconde fois) et, avec --tag, depuis main elle-même.
function checkBranch(branch: string) {
  if (!branch) throw new Error('HEAD détachée : se placer sur une branche avant la release.')
  if (WITH_TAG && branch !== MAIN_BRANCH) {
    throw new Error(`--tag pose le tag directement, réservé à ${MAIN_BRANCH} (branche actuelle — ${branch}).`)
  }
  // main n'accepte que des PR : le commit de release y arrive par celle de develop
  if (!WITH_TAG && branch === MAIN_BRANCH) {
    throw new Error(`Release manuelle depuis develop, pas ${MAIN_BRANCH} (protégée, PR obligatoire).`)
  }

  run(['fetch', 'origin', MAIN_BRANCH, '--tags'])
  try {
    git(['merge-base', '--is-ancestor', `origin/${MAIN_BRANCH}`, 'HEAD'])
  } catch {
    throw new Error(
      `origin/${MAIN_BRANCH} a des commits absents de ${branch}. Les récupérer d'abord — git merge origin/${MAIN_BRANCH}`,
    )
  }
}

function isBumpType(value: string | undefined): value is BumpType {
  return BUMP_TYPES.includes(value as BumpType)
}

// Bump la version, commite, puis pousse (et tague avec --tag).
async function main() {
  const type = process.argv[2]
  if (!isBumpType(type)) {
    console.error(`Usage — node scripts/bump-version.ts <${BUMP_TYPES.join('|')}> [--tag] [--yes]`)
    process.exit(1)
  }

  const branch = git(['branch', '--show-current'])
  checkBranch(branch)

  const packageJson = JSON.parse(readFileSync(PACKAGE_JSON_PATH, 'utf8'))
  const oldVersion = packageJson.version
  const newVersion = nextVersion(oldVersion, type)
  const tagName = `v${newVersion}`

  if (tagExists(tagName)) {
    console.error(`Le tag ${tagName} existe déjà. Abandon.`)
    process.exit(1)
  }

  // Notes de version préparées avant toute écriture : la release s'arrête si l'explication manque.
  const today = new Date()
  const notes =
    type === 'patch'
      ? []
      : RELEASE_NOTES.map(({ lang, file }) => ({
          file,
          content: stampNextRelease(readFileSync(file, 'utf8'), newVersion, today, lang),
        }))

  // package.json — seule occurrence du champ "version" de premier niveau.
  replaceOnce(PACKAGE_JSON_PATH, /"version": "\d+\.\d+\.\d+"/, `"version": "${newVersion}"`)
  syncLockVersion(newVersion)
  notes.forEach(({ file, content }) => writeFileSync(file, content))
  const changedFiles = [PACKAGE_JSON_PATH, PACKAGE_LOCK_PATH, ...notes.map(({ file }) => file)]

  console.log(`\nBump ${type} — ${oldVersion} -> ${newVersion}`)
  console.log(`Fichiers mis à jour — ${changedFiles.map((file) => path.relative(ROOT, file)).join(', ')}`)

  const shouldCommit = await askYesNo(`\nCommiter ces changements ("chore: release ${newVersion}") ?`)
  if (!shouldCommit) {
    console.log('\nChangements laissés non commités.')
    return
  }

  run(['add', ...changedFiles])
  run(['commit', '-m', `chore: release ${newVersion}`])

  const refsToPush = [`HEAD:refs/heads/${branch}`]
  if (WITH_TAG) {
    run(['tag', tagName])
    console.log(`\nTag ${tagName} posé localement.`)
    refsToPush.push(`refs/tags/${tagName}`)
  }

  const shouldPush = await askYesNo(`\nPousser vers origin (${branch}${WITH_TAG ? `, ${tagName}` : ''}) ?`)
  if (shouldPush) {
    // Tout ou rien : si la branche est refusée (ruleset), le tag ne doit pas partir seul, il lancerait
    // release.yml et publierait une version absente de la branche.
    run(['push', '--atomic', 'origin', ...refsToPush])
  } else {
    console.log(`\nRien poussé. Tu peux le faire plus tard avec — git push --atomic origin ${refsToPush.join(' ')}`)
  }

  if (!WITH_TAG) {
    console.log(
      `\nEnsuite — fusionner la PR ${branch} -> ${MAIN_BRANCH} (commit de merge, pas de squash), puis publier avec — npm run release:tag`,
    )
  }
}

try {
  await main()
} catch (err) {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
}
