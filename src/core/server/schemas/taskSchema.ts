import { tagNameSchema, tagSchema } from './tagSchema.js'
import { taskRecurrenceSchema } from './recurrenceSchema.js'
import { taskChecklistSchema } from './checklistSchema.js'
import { documentSchema } from './documentSchema.js'
import { TASK_PRIORITIES } from '../../shared/task.constants.js'
import { DUE_DATE_PATTERN } from '../../shared/dueDate.helper.js'

/** Priorité reçue par l'API : à la création, à la modification et dans un export. */
export const taskPrioritySchema = { type: 'string', enum: [...TASK_PRIORITIES] }

/**
 * Échéance reçue par l'API : jour `YYYY-MM-DD` réel (le format `date` refuse un
 * 30 février), sans heure, ou null.
 */
export const taskDueDateSchema = { type: ['string', 'null'], format: 'date', pattern: DUE_DATE_PATTERN }

export const taskSchema = {
  type: 'object',
  properties: {
    id: { type: 'integer' },
    version: { type: 'string' },
    description: { type: 'string' },
    title: { type: 'string' },
    // none | low | medium | high
    priority: { type: 'string' },
    position: { type: 'integer' },
    isHistorized: { type: 'boolean' },
    historizationDate: { type: ['string', 'null'], format: 'date-time' },
    // null pour les tâches archivées (détachées de leur colonne)
    stageId: { type: ['integer', 'null'] },
    // Tableau de la tâche, écrit par le serveur seul (celui de sa colonne, gardé à
    // l'archivage), null pour une tâche archivée dont le tableau a été supprimé. À
    // déclarer ici, sinon Fastify le retire de toutes les réponses (GET /stages compris)
    boardId: { type: ['integer', 'null'] },
    startDate: { type: ['string', 'null'], format: 'date-time' },
    // Échéance, jour local `YYYY-MM-DD` rendu tel quel
    dueDate: { type: ['string', 'null'] },
    notifiedAt: { type: ['string', 'null'], format: 'date-time' },
    // Rappel reporté depuis la notification, null sans report en attente
    remindAt: { type: ['string', 'null'], format: 'date-time' },
    createdAt: { type: 'string', format: 'date-time' },
    updatedAt: { type: 'string', format: 'date-time' },
    // Tags portés par la tâche, triés par nom. À déclarer ici, sinon Fastify
    // les retire de toutes les réponses qui utilisent ce schéma.
    tags: {
      type: 'array',
      items: tagSchema,
    },
    // Série dont la tâche est une occurrence, avec la date prévue de celle-ci
    // (null hors série), et le résumé de la série. À déclarer ici, comme les tags.
    recurrenceId: { type: ['integer', 'null'] },
    occurrenceDate: { type: ['string', 'null'], format: 'date-time' },
    recurrence: taskRecurrenceSchema,
    // Checklist de la tâche avec ses points triés, null sans point. À déclarer
    // ici, comme les tags, sinon Fastify la retire de toutes les réponses
    // (GET /stages compris).
    checklist: taskChecklistSchema,
    // Documents joints, dans l'ordre d'ajout, sans leur contenu. À déclarer ici,
    // comme les tags, sinon Fastify les retire de toutes les réponses.
    documents: { type: 'array', items: documentSchema },
  },
}

// Noms des tags d'une tâche, rapprochés ou créés par le serveur (cf. tag.helper)
export const taskTagsBody = {
  type: 'array',
  items: tagNameSchema,
}

/**
 * Réponse de POST /tasks/:id/restore : la tâche restaurée, et l'id de
 * l'occurrence retirée avec l'annulation de son archivage (série « après
 * archivage », cf. onOccurrenceRestored), null sinon.
 */
export const taskRestoreResponse = {
  ...taskSchema,
  properties: { ...taskSchema.properties, removedOccurrenceId: { type: ['integer', 'null'] } },
}

// Place du modèle d'une série (cf. SeriesPlacement), colonne et tableau null s'ils ont été supprimés
export const seriesPlacementProperties = {
  stageId: { type: ['integer', 'null'] },
  boardId: { type: ['integer', 'null'] },
}

/**
 * Réponse de POST /tasks/:id/move : la tâche déplacée, et la place du modèle
 * de sa série avant le déplacement quand celui-ci l'a changée, null sinon.
 * L'annulation la renvoie dans `seriesPlace`. À déclarer ici, sinon Fastify
 * la retire de la réponse.
 */
export const taskMoveResponse = {
  ...taskSchema,
  properties: {
    ...taskSchema.properties,
    previousSeries: { type: ['object', 'null'], properties: seriesPlacementProperties },
  },
}
