import type { FastifyInstance } from 'fastify'
import { prisma } from '../../prismaClient.js'
import { taskSchema, taskTagsBody } from '../../schemas/taskSchema.js'
import { idParam, errorResponse, requiredLabel, type IdParams } from '../../schemas/common.js'
import { recurrenceInputSchema } from '../../schemas/recurrenceSchema.js'
import { replyWith } from '../../helpers/task.helper.js'
import { duplicateTask, quickAddTask, type QuickAddBody } from '../../helpers/taskCreate.helper.js'
import { recurrenceInputProblem } from '../../helpers/recurrence.helper.js'
import { appSettings } from '../../../runtime.js'

/**
 * Routes de création d'une tâche hors du dialogue : ajout rapide et duplication.
 *
 * - POST   /tasks/quick-add      → Crée une tâche depuis l'ajout rapide
 * - POST   /tasks/:id/duplicate  → Duplique une tâche sous l'originale
 *
 * @param fastify Instance de Fastify
 */
export default async function taskCreationRoutes(fastify: FastifyInstance) {
  /**
   * POST /tasks/quick-add
   *
   * Crée une tâche depuis la fenêtre d'ajout rapide, avec son titre et, s'ils
   * ont été reconnus dans la saisie, sa date, ses tags et sa répétition (mêmes
   * règles que POST /tasks). Le serveur complète le reste à partir des paramètres : version par défaut, et
   * place en haut ou en bas de la colonne (les autres tâches descendent d'un
   * cran pour une tâche ajoutée en haut). Avec un modèle de checklist, ses
   * points sont copiés dans la tâche, décochés ; un modèle supprimé entre-temps
   * est ignoré, la tâche est créée sans checklist.
   *
   * La tâche va dans la colonne `stageId`. Absente ou supprimée, elle va dans
   * la première colonne du tableau `boardId` (celui qu'affiche le client), ou du
   * premier tableau si celui-ci est absent, a disparu ou n'a aucune colonne. Son
   * tableau est celui de la colonne retenue.
   *
   * @param {Object} req - Requête Fastify
   * @param {Object} req.body - Corps de la requête
   * @param {string} req.body.title - Titre
   * @param {number} [req.body.stageId] - Colonne (repli décrit plus haut si absente ou supprimée)
   * @param {number} [req.body.boardId] - Tableau affiché par le client, repli de la colonne
   * @param {number} [req.body.checklistTemplateId] - Modèle de checklist à appliquer
   * @param {string|null} [req.body.startDate] - Date de début
   * @param {string[]} [req.body.tags] - Noms des tags de la tâche
   * @param {Object} [req.body.recurrence] - Règle de répétition (cf. RecurrenceInput)
   * @param {import('fastify').FastifyReply} reply - Réponse Fastify
   * @returns {Promise<Object|{error: string}>} Objet Task créé, 400 si la règle de
   *   répétition est incohérente, 409 s'il n'y a aucune colonne
   */
  fastify.post(
    '/tasks/quick-add',
    {
      schema: {
        description: "Crée une tâche depuis l'ajout rapide (version et place tirées des paramètres)",
        tags: ['Task'],
        body: {
          type: 'object',
          properties: {
            title: requiredLabel,
            stageId: { type: 'integer' },
            boardId: { type: 'integer' },
            checklistTemplateId: { type: 'integer' },
            startDate: { type: ['string', 'null'], format: 'date-time' },
            tags: taskTagsBody,
            recurrence: recurrenceInputSchema,
          },
          required: ['title'],
        },
        response: {
          200: taskSchema,
          400: errorResponse,
          409: errorResponse,
        },
      },
    },
    async (req, reply) => {
      const body = req.body as QuickAddBody
      const { newTaskPosition, defaultTaskVersion } = appSettings.all()

      if (body.recurrence) {
        const problem = recurrenceInputProblem(body.recurrence, body.startDate ? new Date(body.startDate) : null)
        if (problem) {
          reply.code(400)
          return { error: problem }
        }
      }

      const now = new Date()
      const result = await prisma.$transaction((tx) =>
        quickAddTask(tx, body, { defaultTaskVersion, newTaskPosition }, now),
      )
      return replyWith(reply, result)
    },
  )

  /**
   * POST /tasks/:id/duplicate
   *
   * Duplique une tâche du tableau juste sous l'originale, dans la même
   * colonne (les tâches suivantes descendent d'un cran). La copie reprend la
   * version, la description, la priorité, l'échéance, la date de début (et son rappel déjà envoyé, pour
   * ne pas notifier deux fois, mais pas son report en attente), les tags, les
   * textes des points de la checklist, tous décochés, ses documents, sur les mêmes fichiers, et son tableau. Elle ne
   * fait partie d'aucune série. Le titre est choisi par le renderer, dans la
   * langue de l'interface.
   *
   * @param {Object} req - Requête Fastify
   * @param {Object} req.params - Paramètres de la requête
   * @param {number} req.params.id - ID de la tâche à dupliquer
   * @param {Object} req.body - Corps de la requête
   * @param {string} req.body.title - Titre de la copie
   * @param {import('fastify').FastifyReply} reply - Réponse Fastify
   * @returns {Promise<Object|{error: string}>} Objet Task créé, 404 si la tâche
   *   n'existe pas, 409 si elle est archivée
   */
  fastify.post<{ Params: IdParams }>(
    '/tasks/:id/duplicate',
    {
      schema: {
        description: 'Duplique une tâche du tableau sous l’originale',
        tags: ['Task'],
        params: idParam,
        body: {
          type: 'object',
          properties: { title: requiredLabel },
          required: ['title'],
        },
        response: {
          200: taskSchema,
          404: errorResponse,
          409: errorResponse,
        },
      },
    },
    async (req, reply) => {
      const id = Number(req.params.id)
      const { title } = req.body as { title: string }

      const result = await prisma.$transaction((tx) => duplicateTask(tx, id, title, new Date()))
      return replyWith(reply, result)
    },
  )
}
