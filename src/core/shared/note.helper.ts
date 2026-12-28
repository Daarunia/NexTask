import { NOTE_HREF_PREFIX } from './note.constants.js'
import { normalizeSearchText } from './search.helper.js'

/**
 * Mentions de notes dans un texte Markdown (description de tâche, contenu
 * d'une note). Une mention est un lien Markdown ordinaire vers l'adresse
 * `note:<id>` : `[Recette release 1.13](note:42)`. Le texte du lien est le
 * titre au moment de l'insertion, l'affichage reprend le titre à jour
 * d'après l'id, une note renommée ne casse donc aucune mention.
 */

// Adresse d'une mention dans un lien Markdown, l'id seul étant capturé
const NOTE_LINK = /\]\(note:(\d+)\)/g

/**
 * Ids des notes mentionnées dans un texte, sans doublon, dans l'ordre de
 * première apparition.
 * @param text Texte Markdown
 */
export function mentionedNoteIds(text: string): number[] {
  const ids = new Set<number>()
  for (const match of text.matchAll(NOTE_LINK)) ids.add(Number(match[1]))
  return [...ids]
}

/**
 * Vrai si le texte mentionne la note.
 * @param text Texte Markdown
 * @param noteId Id de la note
 */
export function mentionsNote(text: string, noteId: number): boolean {
  return text.includes(noteMentionHrefMarker(noteId))
}

/**
 * Fin d'une mention de la note dans un texte Markdown, `](note:42)`, assez
 * précise pour une recherche par sous-chaîne (`](note:4)` ne trouve pas la 42).
 * @param noteId Id de la note
 */
export function noteMentionHrefMarker(noteId: number): string {
  return `](${noteHref(noteId)})`
}

/**
 * Adresse d'une note dans un lien Markdown.
 * @param noteId Id de la note
 */
export function noteHref(noteId: number): string {
  return `${NOTE_HREF_PREFIX}${noteId}`
}

/**
 * Id de la note désignée par l'adresse d'un lien, `null` pour un autre lien.
 * @param href Adresse du lien
 */
export function noteIdFromHref(href: string | null | undefined): number | null {
  const match = /^note:(\d+)$/.exec(href ?? '')
  return match ? Number(match[1]) : null
}

/**
 * Mention Markdown d'une note. Les crochets du titre deviendraient la fin du
 * texte du lien : ils sont remplacés par des parenthèses, le titre affiché
 * étant de toute façon relu d'après l'id.
 * @param noteId Id de la note
 * @param title Titre de la note
 */
export function noteMention(noteId: number, title: string): string {
  const text = title.replaceAll('[', '(').replaceAll(']', ')').trim()
  return `[${text}](${noteHref(noteId)})`
}

/** Note proposée par les suggestions d'une mention. */
export interface NoteSuggestionSource {
  id: number
  title: string
}

/**
 * Notes dont le titre contient la saisie (sans casse ni accents), celles qui
 * commencent par elle d'abord, puis dans l'ordre reçu. Une saisie vide garde
 * toutes les notes.
 * @param notes Notes candidates, dans leur ordre de préférence
 * @param query Texte saisi après `[[`
 * @param limit Nombre maximal de notes gardées
 */
export function matchNotes<T extends NoteSuggestionSource>(notes: readonly T[], query: string, limit = 8): T[] {
  const wanted = normalizeSearchText(query)
  if (!wanted) return notes.slice(0, limit)

  const starts: T[] = []
  const contains: T[] = []
  for (const note of notes) {
    const title = normalizeSearchText(note.title)
    if (title.startsWith(wanted)) starts.push(note)
    else if (title.includes(wanted)) contains.push(note)
  }
  return [...starts, ...contains].slice(0, limit)
}
