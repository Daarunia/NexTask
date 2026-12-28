// Notes de version du site (docs/changelog.md et docs/fr/changelog.md) : la prochaine version s'y écrit
// au fil du développement, sous un titre ancré {#next}, et reçoit son numéro et sa date à la release.

import path from 'node:path'
import { ROOT } from './paths.ts'

// Constantes
const NEXT_HEADING = /^## [^\n]*? · ([^\n]+) \{#next\}$/gm

/** Notes de version de chaque langue */
export const RELEASE_NOTES = [
  { lang: 'en', file: path.join(ROOT, 'docs', 'changelog.md') },
  { lang: 'fr', file: path.join(ROOT, 'docs', 'fr', 'changelog.md') },
]

function displayDate(date: Date, lang: string): string {
  const text = new Intl.DateTimeFormat(lang, { dateStyle: 'long' }).format(date)
  return lang === 'fr' ? text.replace(/^1 /, '1er ') : text
}

/**
 * Donne son numéro et sa date à la prochaine version. Lève une erreur si elle n'est pas rédigée :
 * une version mineure ou majeure ne sort pas sans explication.
 */
export function stampNextRelease(markdown: string, version: string, date: Date, lang: string): string {
  const count = markdown.match(NEXT_HEADING)?.length ?? 0
  if (count !== 1) {
    throw new Error(
      `Notes de version (${lang}) : une section « ## … · Titre {#next} » attendue, ${count} trouvée(s). Y expliquer ce que la version ${version} apporte avant de la publier.`,
    )
  }
  // Une version mineure ou majeure s'affiche sans son .0 final
  const heading = `## ${version.replace(/\.0$/, '')} · `
  return markdown.replace(
    NEXT_HEADING,
    (_, title: string) => `${heading}${title} {#v${version}}\n\n_${displayDate(date, lang)}_`,
  )
}
