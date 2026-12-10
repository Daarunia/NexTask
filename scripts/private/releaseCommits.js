// Commits d'une release : ceux qui suivent le tag de version précédent, hors merges, hors
// commits déjà publiés (revenus sous un autre hash) et hors commits de release. Partagé par
// les notes de version (release-notes.js) et la release hebdomadaire (weekly-release-check.js).

import { execFileSync } from 'node:child_process'
import { ROOT } from './paths.js'

// Constantes
export const VERSION_TAG = /^v\d+\.\d+\.\d+$/
export const RELEASE_COMMIT = /^chore: release \d+\.\d+\.\d+$/
// Bumps Dependabot — préfixe chore(deps) pour npm, ci pour les actions GitHub.
export const DEPENDENCY_COMMIT = /^(\w+\(deps\)|ci): bump /i

// Exécute une commande git dans le repo et renvoie sa sortie.
function git(args) {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim()
}

// Liste les commits (hors merges) d'une plage, au format { hash, key, subject }.
// La clé (date d'auteur + sujet) survit au rebase, contrairement au hash.
function listCommits(range) {
  const output = git(['log', '--no-merges', '--format=%H%x09%at%x09%s', range])
  if (!output) return []

  return output.split('\n').map((line) => {
    const [hash, authorDate, subject] = line.split('\t')
    return { hash, key: `${authorDate} ${subject}`, subject }
  })
}

// Tag de version précédent, choisi par numéro de version et pas par atteignabilité : le tag
// d'une release immuable ne peut plus être déplacé et peut rester sur un commit hors branche.
export function previousTag(ref) {
  const current = git(['rev-parse', `${ref}^{commit}`])
  const tags = git(['tag', '--sort=-v:refname'])
    .split('\n')
    .filter((tag) => VERSION_TAG.test(tag))

  // Pour un tag de version, seules les versions inférieures comptent.
  const candidates = VERSION_TAG.test(ref) ? tags.slice(tags.indexOf(ref) + 1) : tags
  return candidates.find((tag) => git(['rev-parse', `${tag}^{commit}`]) !== current)
}

// Commits de ref pas encore publiés, du plus récent au plus ancien, avec le tag précédent.
export function unreleasedCommits(ref) {
  const prevTag = previousTag(ref)

  // Sans tag précédent, toute l'histoire de ref fait partie de la release.
  let commits = listCommits(prevTag ? `${prevTag}..${ref}` : ref)

  if (prevTag) {
    // Des commits déjà publiés peuvent revenir sous un autre hash (rebase entre develop
    // et main), on les écarte en les comparant à tout ce qu'atteint le tag précédent.
    const released = new Set(listCommits(prevTag).map((commit) => commit.key))
    commits = commits.filter((commit) => !released.has(commit.key))
  }

  return { prevTag, commits: commits.filter((commit) => !RELEASE_COMMIT.test(commit.subject)) }
}

// Décide d'une release patch automatique : seulement s'il y a des commits à publier et
// qu'ils sont tous des montées de version de dépendances. Une feature ou un correctif
// demande un choix de version (minor ou patch) et une release manuelle.
export function dependencyReleaseDecision(subjects) {
  if (!subjects.length) return { release: false, reason: 'Aucun commit depuis la dernière release.' }

  const others = subjects.filter((subject) => !DEPENDENCY_COMMIT.test(subject))
  if (others.length) {
    return {
      release: false,
      reason: `${others.length} commit(s) hors dépendances depuis la dernière release, à publier à la main : ${others.join(' | ')}`,
    }
  }

  return { release: true, reason: `${subjects.length} montée(s) de version de dépendances à publier.` }
}
