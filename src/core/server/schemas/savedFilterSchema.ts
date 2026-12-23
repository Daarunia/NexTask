import { SAVED_FILTER_NAME_MAX_LENGTH, SAVED_FILTER_QUERY_MAX_LENGTH } from '../../shared/savedFilter.constants.js'
import { TASK_STATUSES } from '../../shared/search.helper.js'
import { PRIORITY_LEVELS } from '../../shared/task.constants.js'

// Nom de filtre saisi, au moins un caractère non blanc. Fastify répond 400
// sinon. Le trim est fait par les routes.
export const savedFilterNameSchema = {
  type: 'string',
  pattern: String.raw`\S`,
  maxLength: SAVED_FILTER_NAME_MAX_LENGTH,
}

/** Critères d'un filtre, toujours envoyés et renvoyés en entier. */
export const filterCriteriaSchema = {
  type: 'object',
  properties: {
    query: { type: 'string', maxLength: SAVED_FILTER_QUERY_MAX_LENGTH },
    tagIds: { type: 'array', items: { type: 'integer' } },
    statuses: { type: 'array', items: { type: 'string', enum: [...TASK_STATUSES] } },
    priorities: { type: 'array', items: { type: 'string', enum: [...PRIORITY_LEVELS] } },
  },
  required: ['query', 'tagIds', 'statuses', 'priorities'],
}

/** Schéma de réponse d'un filtre enregistré. */
export const savedFilterSchema = {
  type: 'object',
  properties: {
    id: { type: 'integer' },
    name: { type: 'string' },
    position: { type: 'integer' },
    criteria: filterCriteriaSchema,
  },
}
