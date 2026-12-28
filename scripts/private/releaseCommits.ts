// Commits d'une release : ceux qui suivent le tag de version précédent, hors merges, hors
// commits déjà publiés (revenus sous un autre hash) et hors commits de release, pour les notes
// de version (release-notes.ts). Décision de la release hebdomadaire (weekly-release-check.ts),
// qui ne compte que les commits arrivés depuis la dernière release atteignable depuis HEAD.

import { execFileSync } from 'node:child_process'
import { ROOT } from './paths.ts'

// Constantes
export const VERSION_TAG = /^v\d+\.\d+\.\d+$/
export const RELEASE_COMMIT = /^chore: release \d+\.\d+\.\d+$/
// Bumps Dependabot — préfixe chore(deps) pour npm, ci pour les actions GitHub.
export const DEPENDENCY_COMMIT = /^(\w+\(deps\)|ci): bump /i

export interface ReleaseCommit {
  hash: string
  key: string // date d'auteur + sujet, stable d'un rebase à l'autre
  subject: string
}

// Exécute une commande git dans le repo et renvoie sa sortie.
export function git(args: string[]): string {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim()
}

// Liste les commits (hors merges) d'une plage, au format { hash, key, subject }.
// La clé (date d'auteur + sujet) survit au rebase, contrairement au hash.
function listCommits(range: string): ReleaseCommit[] {
  const output = git(['log', '--no-merges', '--format=%H%x09%at%x09%s', range])
  if (!output) return []

  return output.split('\n').map((line) => {
    const [hash, authorDate, subject] = line.split('\t')
    return { hash, key: `${authorDate} ${subject}`, subject }
  })
}

// Tag de version précédent, choisi par numéro de version et pas par atteignabilité : le tag
// d'une release immuable ne peut plus être déplacé et peut rester sur un commit hors branche.
export function previousTag(ref: string): string | undefined {
  const current = git(['rev-parse', `${ref}^{commit}`])
  const tags = git(['tag', '--sort=-v:refname'])
    .split('\n')
    .filter((tag) => VERSION_TAG.test(tag))

  // Pour un tag de version, seules les versions inférieures comptent.
  const candidates = VERSION_TAG.test(ref) ? tags.slice(tags.indexOf(ref) + 1) : tags
  return candidates.find((tag) => git(['rev-parse', `${tag}^{commit}`]) !== current)
}

// Commits de ref pas encore publiés, du plus récent au plus ancien, avec le tag précédent.
export function unreleasedCommits(ref: string): { prevTag: string | undefined; commits: ReleaseCommit[] } {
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
export function dependencyReleaseDecision(subjects: string[]): { release: boolean; reason: string } {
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

// Décide de la release hebdomadaire. subjects : sujets des commits hors merges entre le dernier
// tag de version atteignable depuis HEAD et HEAD, du plus récent au plus ancien en ordre
// topologique (git log --topo-order), commits de release compris. Rien n'est publié si HEAD est
// déjà une release : tag de version posé, ou commit de release dont le tag a été supprimé ou
// n'est pas encore posé. Sinon, seuls comptent les commits arrivés après le dernier commit de
// release, ceux d'avant étant déjà publiés.
export function weeklyReleaseDecision({
  subjects,
  headSubject,
  headTags,
}: {
  subjects: string[]
  headSubject: string
  headTags: string[]
}): { release: boolean; reason: string } {
  const headTag = headTags.find((tag) => VERSION_TAG.test(tag))
  if (headTag) return { release: false, reason: `HEAD est déjà publié en ${headTag}.` }
  if (RELEASE_COMMIT.test(headSubject)) {
    return { release: false, reason: `HEAD est le commit de release « ${headSubject} ».` }
  }

  const lastRelease = subjects.findIndex((subject) => RELEASE_COMMIT.test(subject))
  return dependencyReleaseDecision(lastRelease === -1 ? subjects : subjects.slice(0, lastRelease))
}
