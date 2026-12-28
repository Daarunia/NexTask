import type { FastifyInstance } from 'fastify'
import { prisma } from '../../prismaClient.js'
import {
  seriesPlacementProperties,
  taskDueDateSchema,
  taskMoveResponse,
  taskPrioritySchema,
  taskSchema,
} from '../../schemas/taskSchema.js'
import { idParam, errorResponse, requiredLabel, type IdParams } from '../../schemas/common.js'
import { DueDateError, replyWith } from '../../helpers/task.helper.js'
import { moveTask, type MoveBody } from '../../helpers/taskPlacement.helper.js'
import { updateTaskBatch, type TaskBatchItem } from '../../helpers/taskUpdate.helper.js'
import Logger from '../../../logger.js'

/**
 * Routes de déplacement et d'ordre des tâches.
 *
 * - POST   /tasks/:id/move    → Déplace une tâche vers une colonne, d'un autre tableau au besoin, avec sa série
 * - PATCH  /tasks/batch       → Met à jour plusieurs tâches (ordre du tableau après un glisser-déposer, lots)
 *
 * @param fastify Instance de Fastify
 */
export default async function taskPlacementRoutes(fastify: FastifyInstance) {
  /**
   * POST /tasks/:id/move
   *
   * Déplace une tâche du tableau vers une colonne, de son tableau ou d'un
   * autre (« Autre tableau » du menu de la carte). Avec `position`, elle prend
   * cette place et les tâches qui l'occupent descendent d'un cran, sans
   * `position` elle va en bas de la colonne. Son tableau devient celui de la
   * colonne. Si le tableau change et que la tâche est l'occurrence d'une série
   * en cours, la série prend la colonne et le tableau de la tâche, ses
   * prochaines occurrences naîtront donc dans le nouveau tableau. Sa place
   * d'avant est alors renvoyée dans `previousSeries` (null si la série n'a
   * pas changé).
   *
   * La même route sert à annuler, avec l'ancienne colonne, l'ancienne
   * position et `seriesPlace`, le `previousSeries` reçu : la série reprend
   * alors cette place plutôt que celle de la tâche, colonne du modèle
   * supprimée (null) comprise. Une colonne de `seriesPlace` qui existe donne
   * son tableau, une colonne ou un tableau supprimé depuis devient null (cf.
   * seriesPlacement). Sans changement de tableau, `seriesPlace` est ignoré.
   *
   * @param {Object} req - Requête Fastify
   * @param {Object} req.params - Paramètres de la requête
   * @param {number} req.params.id - ID de la tâche
   * @param {Object} req.body - Corps de la requête
   * @param {number} req.body.stageId - Colonne visée
   * @param {number} [req.body.position] - Position dans cette colonne (en bas si absente)
   * @param {Object} [req.body.seriesPlace] - Place à rendre à la série (annulation), cf. SeriesPlacement
   * @param {import('fastify').FastifyReply} reply - Réponse Fastify
   * @returns {Promise<Object|{error: string}>} Objet Task déplacé, avec sa série à jour
   *   (et `previousSeries`), 404 si la tâche ou la colonne n'existe pas, 409 si la tâche est archivée
   */
  fastify.post<{ Params: IdParams }>(
    '/tasks/:id/move',
    {
      schema: {
        description: "Déplace une tâche vers une colonne, d'un autre tableau au besoin, avec sa série",
        tags: ['Task'],
        params: idParam,
        body: {
          type: 'object',
          properties: {
            stageId: { type: 'integer' },
            position: { type: 'integer', minimum: 0 },
            seriesPlace: {
              type: 'object',
              properties: seriesPlacementProperties,
              required: ['stageId', 'boardId'],
            },
          },
          required: ['stageId'],
        },
        response: {
          200: taskMoveResponse,
          404: errorResponse,
          409: errorResponse,
        },
      },
    },
    async (req, reply) => {
      const id = Number(req.params.id)
      // Champs repris un par un, Fastify laissant passer une propriété non déclarée du corps
      const { stageId, position, seriesPlace } = req.body as MoveBody

      // Transaction : la position calculée reste valable au moment de l'écriture
      const result = await prisma.$transaction((tx) => moveTask(tx, id, { stageId, position, seriesPlace }))
      return replyWith(reply, result)
    },
  )

  /**
   * PATCH /tasks/batch
   *
   * Met à jour plusieurs tâches en une seule requête, dans une transaction.
   * Archivage et désarchivage comme pour PATCH /tasks/:id (date d'archivage,
   * séries « après archivage »). Le tableau de chaque tâche suit sa colonne,
   * même celle d'un autre tableau, sans que sa série suive. Une colonne
   * inconnue annule tout le lot (500), comme une échéance qui précéderait la
   * date de début (400).
   *
   * @param {Object} req - Requête Fastify
   * @param {Array<Object>} req.body - Tableau des tâches à mettre à jour
   * @param {number} req.body[].id - ID de la tâche (requis)
   * @param {string} [req.body[].title] - Titre
   * @param {string} [req.body[].version] - Version
   * @param {string} [req.body[].description] - Description
   * @param {string} [req.body[].priority] - Priorité (cf. TASK_PRIORITIES)
   * @param {number} [req.body[].position] - Position dans la colonne
   * @param {number|null} [req.body[].stageId] - ID de la colonne (null si archivée)
   * @param {boolean} [req.body[].isHistorized] - Tâche historisée ou non
   * @param {string|null} [req.body[].historizationDate] - Date d'historisation
   * @param {string|null} [req.body[].startDate] - Date de début
   * @param {string|null} [req.body[].dueDate] - Échéance, jour `YYYY-MM-DD`
   * @param {string|null} [req.body[].notifiedAt] - Date d'envoi du rappel
   * @param {string|null} [req.body[].remindAt] - Date du rappel reporté
   * @param {import('fastify').FastifyReply} reply - Réponse Fastify
   * @returns {Promise<Array<Object>|{error: string}>} Tableau des tâches complètes mises à jour ou message d'erreur
   */
  fastify.patch<{ Body: TaskBatchItem[] }>(
    '/tasks/batch',
    {
      schema: {
        description: 'Met à jour plusieurs tâches en une seule requête',
        tags: ['Task'],
        body: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'integer' },
              title: requiredLabel,
              version: { type: 'string' },
              description: { type: 'string' },
              priority: taskPrioritySchema,
              position: { type: 'integer' },
              stageId: { type: ['integer', 'null'] },
              isHistorized: { type: 'boolean' },
              historizationDate: {
                type: ['string', 'null'],
                format: 'date-time',
              },
              startDate: { type: ['string', 'null'], format: 'date-time' },
              dueDate: taskDueDateSchema,
              notifiedAt: { type: ['string', 'null'], format: 'date-time' },
              remindAt: { type: ['string', 'null'], format: 'date-time' },
            },
            required: ['id'],
            // Ni les tags ni la checklist ne se modifient en batch, d'où un 400 plutôt
            // qu'une erreur Prisma (500)
            not: { anyOf: [{ required: ['tags'] }, { required: ['checklistItems'] }] },
          },
        },
        response: {
          // Tâches complètes : le store remplace ses entrées de cache par ces objets
          200: {
            type: 'array',
            items: taskSchema,
          },
        },
      },
    },
    async (req, reply) => {
      const tasks = req.body

      if (!tasks.length) {
        return reply.status(400).send({ error: 'Le tableau de tâches est vide' })
      }

      const now = new Date()

      try {
        // On fait un update pour chaque tâche, dans une transaction
        const updatedTasks = await prisma.$transaction((tx) => updateTaskBatch(tx, tasks, now))

        Logger.info(`Batch : ${updatedTasks.length} tâche(s) mise(s) à jour`)
        return updatedTasks
      } catch (error) {
        if (error instanceof DueDateError) return reply.status(400).send({ error: error.message })
        Logger.error(`Erreur lors de la mise à jour batch de ${tasks.length} tâche(s) :`, error)
        return reply.status(500).send({ error: 'Impossible de mettre à jour les tâches' })
      }
    },
  )
}
