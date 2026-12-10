// Types de releaseCommits.js, pour les tests unitaires écrits en TypeScript.

export const VERSION_TAG: RegExp
export const RELEASE_COMMIT: RegExp
export const DEPENDENCY_COMMIT: RegExp

export interface ReleaseCommit {
  hash: string
  key: string // date d'auteur + sujet, stable d'un rebase à l'autre
  subject: string
}

export function previousTag(ref: string): string | undefined

export function unreleasedCommits(ref: string): { prevTag: string | undefined; commits: ReleaseCommit[] }

export function dependencyReleaseDecision(subjects: string[]): { release: boolean; reason: string }
