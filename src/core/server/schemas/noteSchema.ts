import { NOTE_CONTENT_MAX_LENGTH, NOTE_TITLE_MAX_LENGTH } from '../../shared/note.constants.js'

/**
 * Schémas Fastify des notes. Tout champ renvoyé doit être déclaré ici, sinon
 * Fastify le retire des réponses.
 */

/** Note renvoyée par les routes `/notes`. */
export const noteSchema = {
  type: 'object',
  properties: {
    id: { type: 'integer' },
    title: { type: 'string' },
    content: { type: 'string' },
    isPinned: { type: 'boolean' },
    createdAt: { type: 'string', format: 'date-time' },
    updatedAt: { type: 'string', format: 'date-time' },
    // Nombre de tâches, archivées comprises, dont la description mentionne la note
    mentionCount: { type: 'integer' },
  },
}

/** Tâche qui mentionne une note, avec de quoi situer son tableau et sa colonne. */
const noteBacklinkTaskSchema = {
  type: 'object',
  properties: {
    id: { type: 'integer' },
    title: { type: 'string' },
    isHistorized: { type: 'boolean' },
    boardId: { type: ['integer', 'null'] },
    stageId: { type: ['integer', 'null'] },
  },
}

/** Tâches et notes qui mentionnent une note (GET /notes/:id/backlinks). */
export const noteBacklinksSchema = {
  type: 'object',
  properties: {
    tasks: { type: 'array', items: noteBacklinkTaskSchema },
    notes: {
      type: 'array',
      items: { type: 'object', properties: { id: { type: 'integer' }, title: { type: 'string' } } },
    },
  },
}

// Titre saisi, au moins un caractère non blanc. Fastify répond 400 sinon, le
// trim est fait par les routes.
export const noteTitleSchema = {
  type: 'string',
  pattern: String.raw`\S`,
  maxLength: NOTE_TITLE_MAX_LENGTH,
}

// Contenu Markdown, vide permis
export const noteContentSchema = {
  type: 'string',
  maxLength: NOTE_CONTENT_MAX_LENGTH,
}
