import type { FastifyInstance } from 'fastify'
import Logger from '../../logger.js'
import { prisma } from '../prismaClient.js'
import { stageSchema } from '../schemas/stageSchema.js'
import { idParam, errorResponse, messageResponse, requiredLabel, type IdParams } from '../schemas/common.js'
import { taskInclude } from '../helpers/task.helper.js'
import { onArchiveStatesChanged } from '../helpers/recurrence.helper.js'
import { firstBoard } from '../helpers/board.helper.js'
import { TAG_COLORS } from '../../shared/tag.constants.js'

/** Colonne à mettre à jour par PATCH /stages/batch. */
interface StageBatchItem {
  id: number
  name?: string
  position?: number
}

/**
 * Plugin de routes Fastify pour la gestion des stages (Stage)
 *
 * Fournit les endpoints CRUD pour l'entité `Stage` :
 * - GET    /stages       → Liste toutes les stages
 * - GET    /stages/:id   → Récupère une stage par son ID
 * - POST   /stages       → Crée une nouvelle stage
 * - PATCH  /stages/:id   → Modifie une stage existante
 * - DELETE /stages/:id   → Supprime une stage existante et historise ses tâches
 *
 * @param fastify Instance de Fastify
 */
export default async function stagesRoutes(fastify: FastifyInstance) {
  /**
   * GET /stages
   *
   * Récupère la liste complète des stages et des tâches liées.
   *
   * @returns {Promise<Array<Object>>} Tableau d'objets Stage
   */
  fastify.get(
    '/stages',
    {
      schema: {
        description: 'Récupère toutes les colonnes avec leurs tâches',
        tags: ['Stage'],
        response: { 200: { type: 'array', items: stageSchema } },
      },
    },
    async () => {
      return prisma.stage.findMany({
        include: {
          // Tâches avec leurs tags et leur série (même forme que les routes /tasks)
          tasks: { include: taskInclude },
        },
        orderBy: [{ position: 'asc' }, { id: 'asc' }],
      })
    },
  )

  /**
   * GET /stages/:id
   *
   * Récupère une stage unique par son identifiant.
   *
   * @param {Object} req - Requête Fastify
   * @param {Object} req.params - Paramètres de la requête
   * @param {number} req.params.id - ID de la stage
   * @param {import('fastify').FastifyReply} reply - Réponse Fastify
   * @returns {Promise<Object|{error: string}>} Objet Stage ou erreur
   */
  fastify.get<{ Params: IdParams }>(
    '/stages/:id',
    {
      schema: {
        description: 'Récupère une stage par son ID',
        tags: ['Stage'],
        params: idParam,
        response: {
          200: stageSchema,
          404: errorResponse,
        },
      },
    },
    async (req, reply) => {
      const id = Number(req.params.id)
      const stage = await prisma.stage.findUnique({ where: { id } })
      if (!stage) {
        reply.code(404)
        return { error: 'Stage non trouvée' }
      }
      return stage
    },
  )

  /**
   * PATCH /stages/:id
   *
   * Met à jour les informations d'une stage existante. Son tableau ne change
   * pas, un `boardId` reçu est ignoré.
   *
   * @param {Object} req - Requête Fastify
   * @param {Object} req.params - Paramètres de la requête
   * @param {number} req.params.id - ID de la stage
   * @param {Object} req.body - Données à mettre à jour
   * @param {string} [req.body.name] - Nouveau nom
   * @param {number} [req.body.position] - Nouvelle position
   * @param {string|null} [req.body.color] - Couleur parmi TAG_COLORS, null pour la retirer
   * @param {import('fastify').FastifyReply} reply - Réponse Fastify
   * @returns {Promise<Object|{error: string}>} Objet Stage mis à jour ou erreur
   */
  fastify.patch<{ Params: IdParams }>(
    '/stages/:id',
    {
      schema: {
        description: 'Met à jour une stage existante',
        tags: ['Stage'],
        params: idParam,
        body: {
          type: 'object',
          properties: {
            name: requiredLabel,
            position: { type: 'integer' },
            color: { type: ['string', 'null'], enum: [...TAG_COLORS, null] },
          },
        },
        response: {
          200: stageSchema,
          404: errorResponse,
        },
      },
    },
    async (req, reply) => {
      const id = Number(req.params.id)
      // Champs repris un par un, car Fastify laisse passer une propriété non
      // déclarée du corps, et un `boardId` changerait le tableau de la colonne
      // sans ses tâches
      const { name, position, color } = req.body as { name?: string; position?: number; color?: string | null }
      try {
        return await prisma.stage.update({
          where: { id },
          data: { name, position, color },
        })
      } catch (error) {
        Logger.warn(`Échec de la mise à jour de la stage ${id} (traitée comme introuvable) :`, error)
        reply.code(404)
        return { error: 'Stage non trouvée' }
      }
    },
  )

  /**
   * DELETE /stages/:id
   *
   * Supprime une stage par son ID et historise ses tâches, dans une même
   * transaction : si la suppression échoue, aucune tâche n'est archivée. Les
   * séries « après archivage » dont l'occurrence est ainsi archivée calculent
   * leur prochaine date (cf. onArchiveStatesChanged).
   *
   * @param {Object} req - Requête Fastify
   * @param {Object} req.params - Paramètres de la requête
   * @param {number} req.params.id - ID de la stage
   * @param {import('fastify').FastifyReply} reply - Réponse Fastify
   * @returns {Promise<{message: string}|{error: string}>} Message de succès ou erreur
   */
  fastify.delete<{ Params: IdParams }>(
    '/stages/:id',
    {
      schema: {
        description: 'Supprime une stage par son ID et historise ses tâches',
        tags: ['Stage'],
        params: idParam,
        response: {
          200: messageResponse,
          404: errorResponse,
        },
      },
    },
    async (req, reply) => {
      const id = Number(req.params.id)
      try {
        const now = new Date()
        const archived = await prisma.$transaction(async (tx) => {
          const tasks = await tx.task.findMany({
            where: { stageId: id },
            select: { id: true, recurrenceId: true, isHistorized: true },
          })
          await tx.task.updateMany({
            where: { stageId: id },
            data: { isHistorized: true, historizationDate: now, stageId: null, remindAt: null },
          })
          await tx.stage.delete({ where: { id } })

          // Occurrences archivées avec leur colonne : séries « après archivage » libérées
          await onArchiveStatesChanged(
            tx,
            tasks.map((task) => ({
              wasArchived: task.isHistorized,
              task: { recurrenceId: task.recurrenceId, isHistorized: true, historizationDate: now },
            })),
            now,
          )
          return tasks.length
        })

        Logger.info(`Stage ${id} supprimée, ${archived} tâche(s) historisée(s)`)
        return { message: 'Stage supprimée' }
      } catch (error) {
        Logger.warn(`Échec de la suppression de la stage ${id} (traitée comme introuvable) :`, error)
        reply.code(404)
        return { error: 'Stage non trouvée' }
      }
    },
  )

  /**
   * POST /stages
   *
   * Crée une nouvelle stage avec les données fournies, dans le tableau
   * `boardId`, ou à défaut dans le premier tableau (ordre des tableaux, puis id).
   *
   * @param {Object} req - Requête Fastify
   * @param {Object} req.body - Corps de la requête
   * @param {string} req.body.position - Position
   * @param {string} req.body.name - Nom
   * @param {number} [req.body.boardId] - Tableau de la colonne (le premier si absent)
   * @param {import('fastify').FastifyReply} reply - Réponse Fastify
   * @returns {Promise<Object|{error: string}>} Objet Stage créé, 404 si le tableau
   *   demandé n'existe pas, 409 s'il n'existe aucun tableau
   */
  fastify.post(
    '/stages',
    {
      schema: {
        description: 'Crée une nouvelle stage, dans le tableau indiqué ou le premier',
        tags: ['Stage'],
        body: {
          type: 'object',
          properties: {
            name: requiredLabel,
            position: { type: 'integer' },
            boardId: { type: 'integer' },
          },
          required: ['name', 'position'],
        },
        response: {
          200: stageSchema,
          404: errorResponse,
          409: errorResponse,
        },
      },
    },
    async (req, reply) => {
      const { name, position, boardId } = req.body as { name: string; position: number; boardId?: number }

      if (boardId !== undefined) {
        const board = await prisma.board.findUnique({ where: { id: boardId }, select: { id: true } })
        if (!board) {
          Logger.warn(`Création de colonne refusée, tableau ${boardId} introuvable`)
          reply.code(404)
          return { error: 'Tableau non trouvé' }
        }
        return prisma.stage.create({ data: { name, position, boardId } })
      }

      const board = await firstBoard(prisma)
      // Les seeds créent toujours un tableau, ce cas ne vient que d'une base abîmée
      if (!board) {
        Logger.warn('Création de colonne refusée, aucun tableau en base')
        reply.code(409)
        return { error: 'Aucun tableau pour accueillir la colonne' }
      }
      return prisma.stage.create({ data: { name, position, boardId: board.id } })
    },
  )

  /**
   * PATCH /stages/batch
   *
   * Met à jour plusieurs stages en une seule requête.
   *
   * @param {Object} req - Requête Fastify
   * @param {Array<Object>} req.body - Tableau des stages à mettre à jour
   * @param {number} req.body[].id - ID du stage (requis)
   * @param {string} [req.body[].name] - Nom du stage
   * @param {number} [req.body[].position] - Position du stage
   * @param {import('fastify').FastifyReply} reply - Réponse Fastify
   * @returns {Promise<Array<Object>|{error: string}>} Tableau des stages mis à jour ou message d'erreur
   */
  fastify.patch<{ Body: StageBatchItem[] }>(
    '/stages/batch',
    {
      schema: {
        description: 'Met à jour plusieurs stages en une seule requête',
        tags: ['Stage'],
        body: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'integer' },
              name: requiredLabel,
              position: { type: 'integer' },
            },
            required: ['id'],
          },
        },
        response: {
          200: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'integer' },
                name: { type: 'string' },
                position: { type: 'integer' },
              },
            },
          },
        },
      },
    },
    async (req, reply) => {
      const stages = req.body

      if (!stages.length) {
        return reply.status(400).send({ error: 'Le tableau de stages est vide' })
      }

      try {
        // Update chaque stage dans une transaction
        const updatedStages = await prisma.$transaction(
          stages.map((s) =>
            prisma.stage.update({
              where: { id: s.id },
              data: {
                name: s.name,
                position: s.position,
              },
            }),
          ),
        )

        Logger.info(`Batch : ${updatedStages.length} stage(s) mise(s) à jour`)
        return updatedStages
      } catch (error) {
        Logger.error(`Erreur lors de la mise à jour batch de ${stages.length} stage(s) :`, error)
        return reply.status(500).send({ error: 'Impossible de mettre à jour les stages' })
      }
    },
  )
}
