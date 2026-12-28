/**
 * Brouillon d'une note ouverte (cf. NoteEditor) face aux modifications venues
 * d'ailleurs : assistant IA par l'accès MCP, autre éditeur de la même note.
 */

/** Titre et contenu d'une note, côté serveur ou dans un brouillon. */
export interface NoteText {
  title: string
  content: string
}

/**
 * Brouillon à afficher après une modification de la note sur le serveur. Un
 * champ que l'utilisateur n'a pas touché prend la valeur du serveur, un champ
 * en cours de saisie est gardé.
 * @param draft Brouillon affiché
 * @param base Dernier état du serveur connu du brouillon
 * @param server Nouvel état du serveur
 */
export function mergeNoteDraft(draft: NoteText, base: NoteText, server: NoteText): NoteText {
  // Titre comparé une fois nettoyé, comme à l'enregistrement
  const titleUntouched = draft.title.trim() === base.title && server.title !== base.title
  return {
    title: titleUntouched ? server.title : draft.title,
    content: draft.content === base.content ? server.content : draft.content,
  }
}
