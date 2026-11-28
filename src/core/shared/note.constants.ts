/**
 * Limites des notes, partagées entre la validation de l'API et la page Notes.
 * Fichier sans import, cf. settings.constants.ts.
 */

/** Longueur maximale du titre d'une note. */
export const NOTE_TITLE_MAX_LENGTH = 200

/** Longueur maximale du contenu Markdown d'une note (1 million de caractères). */
export const NOTE_CONTENT_MAX_LENGTH = 1_000_000

/** Préfixe de l'adresse d'une mention de note dans un texte Markdown : `[Titre](note:42)`. */
export const NOTE_HREF_PREFIX = 'note:'

/** Saisie qui ouvre les suggestions de notes dans un éditeur Markdown. */
export const NOTE_MENTION_TRIGGER = '[['
