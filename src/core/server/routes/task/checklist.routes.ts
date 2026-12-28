import type { FastifyInstance } from 'fastify'
import { prisma } from '../../prismaClient.js'
import { taskSchema } from '../../schemas/taskSchema.js'
import { errorResponse } from '../../schemas/common.js'
import { replyWith } from '../../helpers/task.helper.js'
import { checkTaskChecklistItem } from '../../helpers/taskUpdate.helper.js'

/**
 * Routes de la checklist d'une tâche, en dehors de son enregistrement complet
 * (PATCH /tasks/:id).
 *
 * - PATCH  /tasks/:id/checklist/items/:itemId → Coche ou décoche un point depuis la carte
 *
 * @param fastify Instance de Fastify
 */
export default async function taskChecklistRoutes(fastify: FastifyInstance) {
  /**
   * PATCH /tasks/:id/checklist/items/:itemId
   *
   * Coche ou décoche un seul point de la checklist d'une tâche, depuis la
   * carte du tableau, sans renvoyer toute la liste. Une coche ne part jamais
   * dans le modèle d'une série (seuls les textes y vont), la série n'est donc
   * pas touchée.
   *
   * @param {Object} req - Requête Fastify
   * @param {Object} req.params - Paramètres de la requête
   * @param {number} req.params.id - ID de la tâche
   * @param {number} req.params.itemId - ID du point
   * @param {Object} req.body - Corps de la requête
   * @param {boolean} req.body.isChecked - Nouvel état du point
   * @param {import('fastify').FastifyReply} reply - Réponse Fastify
   * @returns {Promise<Object|{error: string}>} Objet Task à jour avec sa checklist,
   *   404 si la tâche n'existe pas ou si le point n'est pas dans sa checklist
   */
  fastify.patch(
    '/tasks/:id/checklist/items/:itemId',
    {
      schema: {
        description: "Coche ou décoche un point de la checklist d'une tâche",
        tags: ['Task'],
        params: {
          type: 'object',
          properties: { id: { type: 'integer' }, itemId: { type: 'integer' } },
          required: ['id', 'itemId'],
        },
        body: {
          type: 'object',
          properties: { isChecked: { type: 'boolean' } },
          required: ['isChecked'],
        },
        response: {
          200: taskSchema,
          404: errorResponse,
        },
      },
    },
    async (req, reply) => {
      const { id, itemId } = req.params as { id: number; itemId: number }
      const { isChecked } = req.body as { isChecked: boolean }

      const result = await prisma.$transaction((tx) => checkTaskChecklistItem(tx, id, itemId, isChecked, new Date()))
      return replyWith(reply, result)
    },
  )
}
