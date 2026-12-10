// Génère les notes d'une release à partir des commits depuis le tag précédent, groupés
// par type (convention des messages de commit). Remplace --generate-notes de GitHub, qui
// ne liste que les PR mergées et ignore donc tout ce qui est mergé en local.
//
// Usage — node scripts/release-notes.js [tag|ref]  (HEAD par défaut, notes sur stdout)

import { DEPENDENCY_COMMIT, VERSION_TAG, unreleasedCommits } from './private/releaseCommits.js'

// Constantes
const SECTIONS = [
  { title: 'Features', match: (subject) => /^feat(\(.+\))?!?:/.test(subject) },
  { title: 'Fixes', match: (subject) => /^fix(\(.+\))?!?:/.test(subject) },
  { title: 'Dependencies', match: (subject) => DEPENDENCY_COMMIT.test(subject) },
  { title: 'Other changes', match: () => true },
]

// Lien vers un commit si on connaît le dépôt GitHub (variables fournies par Actions).
function commitLink(hash) {
  const { GITHUB_SERVER_URL, GITHUB_REPOSITORY } = process.env
  const short = hash.slice(0, 7)
  return GITHUB_REPOSITORY ? `[${short}](${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/commit/${hash})` : short
}

function main() {
  const ref = process.argv[2] ?? 'HEAD'
  const { prevTag, commits } = unreleasedCommits(ref)

  const lines = []
  const remaining = new Set(commits)

  for (const section of SECTIONS) {
    const sectionCommits = [...remaining].filter((commit) => section.match(commit.subject))
    if (!sectionCommits.length) continue

    sectionCommits.forEach((commit) => remaining.delete(commit))
    lines.push(`## ${section.title}`, '')
    // git log liste du plus récent au plus ancien, on remet dans l'ordre chronologique.
    sectionCommits.reverse().forEach((commit) => lines.push(`* ${commit.subject} (${commitLink(commit.hash)})`))
    lines.push('')
  }

  if (!commits.length) lines.push('No changes since the previous release.', '')

  const { GITHUB_SERVER_URL, GITHUB_REPOSITORY } = process.env
  if (prevTag && GITHUB_REPOSITORY && VERSION_TAG.test(ref)) {
    lines.push(`**Full Changelog**: ${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/compare/${prevTag}...${ref}`)
  }

  console.log(lines.join('\n').trim())
}

try {
  main()
} catch (err) {
  console.error(err.message)
  process.exit(1)
}
