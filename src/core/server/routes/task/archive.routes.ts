import type { FastifyInstance } from 'fastify'
import { prisma } from '../../prismaClient.js'
import { taskRestoreResponse } from '../../schemas/taskSchema.js'
import { idParam, errorResponse, messageResponse, type IdParams } from '../../schemas/common.js'
import { replyWith } from '../../helpers/task.helper.js'
import { archiveTask, restoreTask, type RestorePlace } from '../../helpers/taskPlacement.helper.js'
import Logger from '../../../logger.js'

/**
 * Routes d'archivage d'une tâche et de sa restauration.
 *
 * - PUT    /tasks/:id         → Archive (historise) une tâche
 * - POST   /tasks/:id/restore → Restaure une tâche archivée (à sa place ou en bas de la première colonne de son tableau, sinon d'un tableau de repli)
 *
 * @param fastify Instance de Fastify
 */
export default async function taskArchiveRoutes(fastify: FastifyInstance) {
  /**
   * PUT /tasks/:id
   *
   * Met à jour une tâche en la marquant comme historisée. Archiver la dernière
   * occurrence au tableau d'une série « après archivage » lui donne sa
   * prochaine date (cf. onArchiveStatesChanged), dans la même transaction.
   *
   * @param {Object} req - Requête Fastify
   * @param {Object} req.params - Paramètres de la requête
   * @param {number} req.params.id - ID de la tâche
   * @param {import('fastify').FastifyReply} reply - Réponse Fastify
   * @returns {Promise<{message: string}|{error: string}>} Message de succès ou erreur (404 si la tâche n'existe pas)
   */
  fastify.put<{ Params: IdParams }>(
    '/tasks/:id',
    {
      schema: {
        description: 'Marque une tâche comme historisée par son ID',
        tags: ['Task'],
        params: idParam,
        response: {
          200: messageResponse,
          404: errorResponse,
        },
      },
    },
    async (req, reply) => {
      const id = Number(req.params.id)
      const now = new Date()
      try {
        const updatedTask = await prisma.$transaction((tx) => archiveTask(tx, id, now))
        return { message: `Tâche ${updatedTask.id} marquée comme historisée` }
      } catch (error) {
        Logger.warn(`Échec de l'historisation de la tâche ${id} (traitée comme introuvable) :`, error)
        reply.code(404)
        return { error: 'Tâche non trouvée' }
      }
    },
  )

  /**
   * POST /tasks/:id/restore
   *
   * Restaure une tâche archivée : elle quitte les archives et reprend place au
   * tableau. Ses tags sont conservés.
   *
   * Sans paramètre, elle va en bas de la première colonne (plus petite
   * position) de son tableau. Si ce tableau a été supprimé ou n'a aucune
   * colonne, celui de `boardId` est pris (tableau affiché par l'interface),
   * puis le premier tableau, comme pour l'ajout rapide. Avec `stageId` et
   * `position` (annulation d'un archivage), elle reprend cette place : les
   * tâches qui l'occupent descendent d'un cran. Si cette colonne n'existe
   * plus, la place par défaut est utilisée. Dans tous les cas, son tableau
   * devient celui de la colonne retenue.
   *
   * Occurrence d'une série « après archivage » : la série l'attend de
   * nouveau, et l'occurrence née de son archivage est retirée si elle n'a pas
   * été modifiée (cf. onOccurrenceRestored) ; son id est renvoyé dans
   * `removedOccurrenceId`, pour que l'interface retire sa carte.
   *
   * @param {Object} req - Requête Fastify
   * @param {Object} req.params - Paramètres de la requête
   * @param {number} req.params.id - ID de la tâche
   * @param {Object} req.query - Paramètres de requête
   * @param {number} [req.query.stageId] - Colonne où restaurer la tâche
   * @param {number} [req.query.position] - Position dans cette colonne
   * @param {number} [req.query.boardId] - Tableau de repli, pour une tâche dont le tableau a été supprimé ou n'a aucune colonne
   * @param {import('fastify').FastifyReply} reply - Réponse Fastify
   * @returns {Promise<Object|{error: string}>} Objet Task restauré avec ses tags (et
   *   `removedOccurrenceId`), 404 si la tâche n'existe pas, 409 si elle n'est pas
   *   archivée ou si aucun de ces tableaux n'a de colonne
   */
  fastify.post<{ Params: IdParams }>(
    '/tasks/:id/restore',
    {
      schema: {
        description:
          'Restaure une tâche archivée, à la place indiquée ou en bas de la première colonne de son tableau (sinon du tableau de repli, puis du premier)',
        tags: ['Task'],
        params: idParam,
        // En query plutôt qu'en corps : la restauration depuis les archives n'envoie rien
        querystring: {
          type: 'object',
          properties: {
            stageId: { type: 'integer' },
            position: { type: 'integer', minimum: 0 },
            boardId: { type: 'integer' },
          },
          // L'un ne va pas sans l'autre
          dependencies: { stageId: ['position'], position: ['stageId'] },
        },
        response: {
          200: taskRestoreResponse,
          404: errorResponse,
          409: errorResponse,
        },
      },
    },
    async (req, reply) => {
      const id = Number(req.params.id)
      const place = req.query as RestorePlace

      // Transaction : la position calculée reste valable au moment de l'écriture
      const result = await prisma.$transaction((tx) => restoreTask(tx, id, place))
      return replyWith(reply, result)
    },
  )
}
