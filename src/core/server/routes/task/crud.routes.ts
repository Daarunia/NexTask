import type { FastifyInstance } from 'fastify'
import { prisma } from '../../prismaClient.js'
import { Prisma } from '../../../prisma/generated/prisma/client.js'
import { taskDueDateSchema, taskPrioritySchema, taskSchema, taskTagsBody } from '../../schemas/taskSchema.js'
import { idParam, errorResponse, messageResponse, requiredLabel, type IdParams } from '../../schemas/common.js'
import { nullableRecurrenceInputSchema, recurrenceInputSchema } from '../../schemas/recurrenceSchema.js'
import { taskChecklistItemsSchema } from '../../schemas/checklistSchema.js'
import { replyWith, taskInclude, taskListOrder } from '../../helpers/task.helper.js'
import { createTask, taskCreationProblem, type TaskCreateBody } from '../../helpers/taskCreate.helper.js'
import { deleteTask, updateTask, type TaskUpdateBody } from '../../helpers/taskUpdate.helper.js'
import { releaseDocumentFiles } from '../../../database/documentStore.js'
import { settingsStore } from '../../../../main/stores/settings.js'
import { TASK_VERSION_MAX_LENGTH } from '../../../shared/settings.constants.js'
import Logger from '../../../logger.js'

/**
 * Routes de base des tâches : lecture, création, modification et suppression.
 *
 * - GET    /tasks       → Liste toutes les tâches
 * - GET    /tasks/:id   → Récupère une tâche par son ID
 * - POST   /tasks       → Crée une nouvelle tâche
 * - PATCH  /tasks/:id   → Modifie une tâche existante
 * - DELETE /tasks/:id   → Supprime une tâche existante
 *
 * @param fastify Instance de Fastify
 */
export default async function taskCrudRoutes(fastify: FastifyInstance) {
  /**
   * GET /tasks
   *
   * Récupère la liste des tâches, toutes ou filtrées sur leur historisation.
   * Les tâches sont triées par colonne puis par position, sauf les tâches
   * archivées seules (`isHistorized=true`), triées de la plus récemment
   * archivée à la plus ancienne.
   *
   * @param {Object} request - Requête Fastify
   * @param {Object} request.query - Paramètres de requête
   * @param {boolean} [request.query.isHistorized] - Seulement les tâches archivées (true) ou actives (false)
   * @returns {Promise<Array<Object>>} Tableau d'objets Task
   */
  fastify.get(
    '/tasks',
    {
      schema: {
        description: 'Récupère toutes les tâches',
        tags: ['Task'],
        querystring: {
          type: 'object',
          properties: {
            isHistorized: { type: 'boolean' },
          },
        },
        response: {
          200: {
            type: 'array',
            items: taskSchema,
          },
        },
      },
    },
    async (request) => {
      // Même nom que dans le schéma `querystring`, sinon Fastify le retire
      const { isHistorized } = request.query as { isHistorized?: boolean }

      return prisma.task.findMany({
        where: isHistorized === undefined ? undefined : { isHistorized },
        orderBy: taskListOrder(isHistorized),
        include: taskInclude,
      })
    },
  )

  /**
   * GET /tasks/:id
   *
   * Récupère une tâche unique par son identifiant.
   *
   * @param {Object} req - Requête Fastify
   * @param {Object} req.params - Paramètres de la requête
   * @param {number} req.params.id - ID de la tâche
   * @param {import('fastify').FastifyReply} reply - Réponse Fastify
   * @returns {Promise<Object|{error: string}>} Objet Task ou erreur
   */
  fastify.get<{ Params: IdParams }>(
    '/tasks/:id',
    {
      schema: {
        description: 'Récupère une tâche par son ID',
        tags: ['Task'],
        params: idParam,
        response: {
          200: taskSchema,
          404: errorResponse,
        },
      },
    },
    async (req, reply) => {
      const id = Number(req.params.id)
      const task = await prisma.task.findUnique({ where: { id }, include: taskInclude })
      if (!task) {
        reply.code(404)
        return { error: 'Tâche non trouvée' }
      }
      return task
    },
  )

  /**
   * POST /tasks
   *
   * Crée une nouvelle tâche avec les données fournies.
   *
   * Les tags sont transmis par leur nom : les noms connus (sans tenir compte
   * de la casse) sont réutilisés, les autres créés. Avec `recurrence`, la
   * tâche est la première occurrence d'une nouvelle série (date de début
   * obligatoire), qui garde l'écart entre son début et son échéance. Avec
   * `checklistItems`, la tâche naît avec sa checklist,
   * textes nettoyés et vides retirés, les points cochés datés de maintenant
   * (cf. planChecklistSync). Tags, tâche, checklist et série sont écrits dans
   * une même transaction. Le tableau de la tâche est celui de sa colonne.
   *
   * Sans version, la tâche prend la version par défaut des paramètres ; sans
   * position, elle se place comme une tâche ajoutée rapidement (en haut ou en
   * bas de la colonne selon les paramètres). Le renderer envoie les deux,
   * l'accès MCP les laisse au serveur.
   *
   * @param {Object} req - Requête Fastify
   * @param {Object} req.body - Corps de la requête
   * @param {number} req.body.stageId - ID de la colonne
   * @param {string} req.body.title - Titre
   * @param {string} [req.body.version] - Version associée (défaut : celle des paramètres)
   * @param {string} [req.body.description] - Description (défaut : vide)
   * @param {number} [req.body.position] - Position dans la colonne (défaut : selon les paramètres)
   * @param {string} [req.body.priority] - Priorité (défaut : aucune, cf. TASK_PRIORITIES)
   * @param {string|null} [req.body.startDate] - Date de début
   * @param {string|null} [req.body.dueDate] - Échéance, jour `YYYY-MM-DD` (pas avant le jour de début)
   * @param {string[]} [req.body.tags] - Noms des tags de la tâche
   * @param {Object} [req.body.recurrence] - Règle de répétition (cf. RecurrenceInput)
   * @param {Object[]} [req.body.checklistItems] - Points de la checklist, dans l'ordre (cf. ChecklistItemInput)
   * @param {import('fastify').FastifyReply} reply - Réponse Fastify
   * @returns {Promise<Object|{error: string}>} Objet Task créé, avec ses tags, sa checklist et sa série,
   *   400 si la règle de répétition est incohérente, si l'échéance précède le début ou
   *   si un point est invalide, 404 si la colonne n'existe pas
   */
  fastify.post(
    '/tasks',
    {
      schema: {
        description: 'Crée une nouvelle tâche',
        tags: ['Task'],
        body: {
          type: 'object',
          properties: {
            stageId: { type: 'number' },
            version: { type: 'string', maxLength: TASK_VERSION_MAX_LENGTH },
            description: { type: 'string' },
            position: { type: 'integer' },
            title: requiredLabel,
            priority: taskPrioritySchema,
            startDate: { type: ['string', 'null'], format: 'date-time' },
            dueDate: taskDueDateSchema,
            tags: taskTagsBody,
            recurrence: recurrenceInputSchema,
            checklistItems: taskChecklistItemsSchema,
          },
          required: ['stageId', 'title'],
        },
        response: { 200: taskSchema, 400: errorResponse, 404: errorResponse },
      },
    },
    async (req, reply) => {
      const body = req.body as TaskCreateBody

      const startDate = body.startDate ? new Date(body.startDate) : null
      const problem = taskCreationProblem(startDate, body.dueDate ?? null, body.recurrence)
      if (problem) {
        reply.code(400)
        return { error: problem }
      }

      const { defaultTaskVersion, newTaskPosition } = settingsStore.store
      const now = new Date()
      const result = await prisma.$transaction((tx) =>
        createTask(tx, body, { defaultTaskVersion, newTaskPosition }, now),
      )
      return replyWith(reply, result)
    },
  )

  /**
   * PATCH /tasks/:id
   *
   * Met à jour les informations d'une tâche existante.
   *
   * `tags` absent laisse les tags inchangés, `tags: []` les retire tous.
   * Sinon la tâche porte exactement les tags nommés, rapprochés ou créés
   * comme pour POST /tasks, dans la même transaction que la mise à jour.
   *
   * Pour la checklist, `checklistItems` absent la laisse inchangée, `[]` la supprime
   * avec tous ses points. Sinon la liste envoyée la remplace, dans l'ordre. Un
   * point avec l'id d'un point de la tâche est modifié, un point sans id
   * (ou avec un id étranger à la tâche) est créé, un point absent est
   * supprimé. Le serveur date la coche (`checkedAt`), cf. planChecklistSync.
   *
   * Répétition :
   * - `recurrence` absent laisse la série inchangée ;
   * - un objet crée une série dont la tâche est la première occurrence, ou
   *   modifie la règle de sa série (prochaine date recalculée sans
   *   rattrapage, selon son mode, cf. updateSeriesRule) ;
   * - `null` arrête sa série, dont les occurrences sont conservées.
   * Avec `applyToSeries` (par défaut), le contenu modifié (titre, description,
   * version, priorité, tags, colonne) est aussi reporté sur le modèle des prochaines
   * occurrences. Les textes des points de la checklist le sont s'ils ont
   * changé (point ajouté, retiré, renommé ou déplacé), jamais une simple
   * coche. Une échéance changée y donne son écart avec le début de la tâche.
   * Les occurrences existantes ne changent pas.
   *
   * Échéance : elle ne peut pas précéder le jour de début, même si une seule des
   * deux dates est envoyée (400). Avec `shiftDueDate` (déplacement d'une carte,
   * date rapide), une échéance non envoyée que le nouveau début dépasse est
   * décalée du même nombre de jours plutôt que refusée (cf. movedDueDate).
   *
   * Archivage (`isHistorized: true`, daté de maintenant sans
   * `historizationDate`) et désarchivage d'une occurrence d'une série « après
   * archivage » : la série calcule sa prochaine date ou se remet en attente
   * (cf. onArchiveStatesChanged).
   *
   * L'archivage et le changement de `startDate` annulent le rappel reporté
   * (cf. cancelsSnooze).
   *
   * Le tableau de la tâche suit `stageId` quand il désigne une colonne, et ne
   * change pas avec `stageId: null` (archivage). Le client ne l'envoie jamais.
   *
   * @param {Object} req - Requête Fastify
   * @param {Object} req.params - Paramètres de la requête
   * @param {number} req.params.id - ID de la tâche
   * @param {Object} req.body - Données à mettre à jour
   * @param {string} [req.body.priority] - Priorité (cf. TASK_PRIORITIES)
   * @param {string|null} [req.body.dueDate] - Échéance, jour `YYYY-MM-DD`
   * @param {boolean} [req.body.shiftDueDate] - Décaler l'échéance dépassée par le nouveau début (défaut : false)
   * @param {string[]} [req.body.tags] - Noms des tags de la tâche (remplacent les actuels)
   * @param {Object[]} [req.body.checklistItems] - Points de la checklist (remplacent les actuels)
   * @param {Object|null} [req.body.recurrence] - Règle de répétition, null pour arrêter la série
   * @param {boolean} [req.body.applyToSeries] - Reporter le contenu sur le modèle de la série (défaut : true)
   * @param {import('fastify').FastifyReply} reply - Réponse Fastify
   * @returns {Promise<Object|{error: string}>} Objet Task mis à jour avec ses tags, sa checklist
   *   et sa série, 400 si la règle de répétition est incohérente, si l'échéance précède le
   *   début ou si un point est invalide, 404 si la tâche ou la colonne n'existe pas,
   *   500 pour toute autre erreur
   */
  fastify.patch<{ Params: IdParams }>(
    '/tasks/:id',
    {
      schema: {
        description: 'Met à jour une tâche existante',
        tags: ['Task'],
        params: idParam,
        body: {
          type: 'object',
          properties: {
            title: requiredLabel,
            version: { type: 'string', maxLength: TASK_VERSION_MAX_LENGTH },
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
            shiftDueDate: { type: 'boolean' },
            notifiedAt: { type: ['string', 'null'], format: 'date-time' },
            remindAt: { type: ['string', 'null'], format: 'date-time' },
            tags: taskTagsBody,
            recurrence: nullableRecurrenceInputSchema,
            applyToSeries: { type: 'boolean' },
            checklistItems: taskChecklistItemsSchema,
          },
        },
        response: {
          200: taskSchema,
          400: errorResponse,
          404: errorResponse,
          500: errorResponse,
        },
      },
    },
    async (req, reply) => {
      const id = Number(req.params.id)
      const now = new Date()

      try {
        // Transaction : si la tâche n'existe pas ou si la règle est refusée, rien n'est écrit
        const result = await prisma.$transaction((tx) => updateTask(tx, id, req.body as TaskUpdateBody, now))
        return replyWith(reply, result)
      } catch (error) {
        // P2025 : enregistrement à mettre à jour introuvable
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
          Logger.warn(`Mise à jour de la tâche ${id} impossible, tâche introuvable`)
          reply.code(404)
          return { error: 'Tâche non trouvée' }
        }

        Logger.error(`Erreur lors de la mise à jour de la tâche ${id} :`, error)
        reply.code(500)
        return { error: 'Impossible de mettre à jour la tâche' }
      }
    },
  )

  /**
   * DELETE /tasks/:id
   *
   * Supprime une tâche par son ID. Supprimer l'occurrence au tableau d'une
   * série « après archivage » la libère comme un archivage (cf. onOccurrenceDeleted).
   * Ses documents partent avec elle, et leurs fichiers s'ils ne servent à aucune
   * autre tâche (cf. releaseDocumentFiles).
   *
   * @param {Object} req - Requête Fastify
   * @param {Object} req.params - Paramètres de la requête
   * @param {number} req.params.id - ID de la tâche
   * @param {import('fastify').FastifyReply} reply - Réponse Fastify
   * @returns {Promise<{message: string}|{error: string}>} Message de succès ou erreur
   */
  fastify.delete<{ Params: IdParams }>(
    '/tasks/:id',
    {
      schema: {
        description: 'Supprime une tâche par son ID',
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
      try {
        const hashes = await prisma.$transaction((tx) => deleteTask(tx, id, new Date()))
        await releaseDocumentFiles(hashes)
        Logger.info(`Tâche ${id} supprimée`)
        return { message: 'Tâche supprimée' }
      } catch (error) {
        Logger.warn(`Échec de la suppression de la tâche ${id} (traitée comme introuvable) :`, error)
        reply.code(404)
        return { error: 'Tâche non trouvée' }
      }
    },
  )
}
