import type { FastifyInstance } from 'fastify'
import Logger from '../../logger.js'
import { prisma } from '../prismaClient.js'
import { noteBacklinksSchema, noteContentSchema, noteSchema, noteTitleSchema } from '../schemas/noteSchema.js'
import { idParam, errorResponse, messageResponse, type IdParams } from '../schemas/common.js'
import { noteBacklinks, taskMentionCounts } from '../helpers/note.helper.js'

const NOT_FOUND = 'Note non trouvée'

// Un contenu au plafond dépasse la limite par défaut de Fastify (1 Mo) une fois en JSON
const NOTE_BODY_LIMIT = 8 * 1024 * 1024

/** Champs d'une note envoyés à la création ou à la modification. */
interface NoteBody {
  title?: string
  content?: string
  isPinned?: boolean
}

/**
 * Plugin de routes Fastify pour les notes (page Notes, mentions `[[` des
 * descriptions de tâche). Les mentions sont des liens `[Titre](note:<id>)`
 * dans les textes, relus à la demande (cf. helpers/note.helper.ts).
 * - GET    /notes                → Liste les notes, épinglées d'abord, puis les plus récentes
 * - GET    /notes/:id/backlinks  → Tâches et notes qui mentionnent une note
 * - POST   /notes                → Crée une note
 * - PATCH  /notes/:id            → Modifie le titre, le contenu ou l'épinglage d'une note
 * - DELETE /notes/:id            → Supprime une note, ses mentions restent dans les textes
 *
 * @param fastify Instance de Fastify
 */
export default async function noteRoutes(fastify: FastifyInstance) {
  /**
   * GET /notes
   *
   * Récupère toutes les notes, épinglées d'abord, puis de la plus récemment
   * modifiée à la plus ancienne, chacune avec le nombre de tâches qui la
   * mentionnent.
   *
   * @returns {Promise<Array<Object>>} Tableau de notes
   */
  fastify.get(
    '/notes',
    {
      schema: {
        description: 'Récupère toutes les notes, épinglées d’abord, avec le nombre de tâches qui les mentionnent',
        tags: ['Note'],
        response: { 200: { type: 'array', items: noteSchema } },
      },
    },
    async () => {
      const [notes, counts] = await Promise.all([
        prisma.note.findMany({ orderBy: [{ isPinned: 'desc' }, { updatedAt: 'desc' }, { id: 'desc' }] }),
        taskMentionCounts(),
      ])
      return notes.map((note) => ({ ...note, mentionCount: counts.get(note.id) ?? 0 }))
    },
  )

  /**
   * GET /notes/:id/backlinks
   *
   * Tâches (archivées comprises) et autres notes dont le texte mentionne la note.
   *
   * @param {Object} req - Requête Fastify
   * @param {Object} req.params - Paramètres de la requête
   * @param {number} req.params.id - ID de la note
   * @param {import('fastify').FastifyReply} reply - Réponse Fastify
   * @returns {Promise<Object|{error: string}>} Tâches et notes, 404 si la note n'existe pas
   */
  fastify.get<{ Params: IdParams }>(
    '/notes/:id/backlinks',
    {
      schema: {
        description: 'Tâches et notes qui mentionnent une note',
        tags: ['Note'],
        params: idParam,
        response: { 200: noteBacklinksSchema, 404: errorResponse },
      },
    },
    async (req, reply) => {
      const id = Number(req.params.id)
      if (!(await prisma.note.count({ where: { id } }))) {
        reply.code(404)
        return { error: NOT_FOUND }
      }
      return noteBacklinks(id)
    },
  )

  /**
   * POST /notes
   *
   * Crée une note. Le titre est nettoyé (trim), plusieurs notes peuvent porter
   * le même titre (les mentions désignent l'id).
   *
   * @param {Object} req - Requête Fastify
   * @param {Object} req.body - Données de la note
   * @param {string} req.body.title - Titre
   * @param {string} [req.body.content] - Contenu Markdown (vide par défaut)
   * @param {boolean} [req.body.isPinned] - Épinglée (non par défaut)
   * @param {import('fastify').FastifyReply} reply - Réponse Fastify
   * @returns {Promise<Object>} Note créée (201)
   */
  fastify.post(
    '/notes',
    {
      bodyLimit: NOTE_BODY_LIMIT,
      schema: {
        description: 'Crée une note',
        tags: ['Note'],
        body: {
          type: 'object',
          properties: { title: noteTitleSchema, content: noteContentSchema, isPinned: { type: 'boolean' } },
          required: ['title'],
        },
        response: { 201: noteSchema },
      },
    },
    async (req, reply) => {
      const { title, content = '', isPinned = false } = req.body as Required<Pick<NoteBody, 'title'>> & NoteBody
      const created = await prisma.note.create({ data: { title: title.trim(), content, isPinned } })

      Logger.info(`Note ${created.id} créée`)
      reply.code(201)
      return { ...created, mentionCount: 0 }
    },
  )

  /**
   * PATCH /notes/:id
   *
   * Modifie le titre (nettoyé), le contenu et/ou l'épinglage d'une note.
   *
   * @param {Object} req - Requête Fastify
   * @param {Object} req.params - Paramètres de la requête
   * @param {number} req.params.id - ID de la note
   * @param {Object} req.body - Champs modifiés (au moins un)
   * @param {import('fastify').FastifyReply} reply - Réponse Fastify
   * @returns {Promise<Object|{error: string}>} Note mise à jour, 404 si elle n'existe pas
   */
  fastify.patch<{ Params: IdParams }>(
    '/notes/:id',
    {
      bodyLimit: NOTE_BODY_LIMIT,
      schema: {
        description: 'Modifie le titre, le contenu ou l’épinglage d’une note',
        tags: ['Note'],
        params: idParam,
        body: {
          type: 'object',
          properties: { title: noteTitleSchema, content: noteContentSchema, isPinned: { type: 'boolean' } },
          minProperties: 1,
        },
        response: { 200: noteSchema, 404: errorResponse },
      },
    },
    async (req, reply) => {
      const id = Number(req.params.id)
      const { title, content, isPinned } = req.body as NoteBody

      // updateMany : pas d'exception pour une note inconnue
      const { count } = await prisma.note.updateMany({
        where: { id },
        data: { title: title?.trim(), content, isPinned },
      })
      if (!count) {
        Logger.warn(`Modification de la note ${id} impossible, note introuvable`)
        reply.code(404)
        return { error: NOT_FOUND }
      }

      const [note, counts] = await Promise.all([prisma.note.findUniqueOrThrow({ where: { id } }), taskMentionCounts()])
      Logger.info(`Note ${id} mise à jour`)
      return { ...note, mentionCount: counts.get(id) ?? 0 }
    },
  )

  /**
   * DELETE /notes/:id
   *
   * Supprime une note. Les mentions qui la désignent restent dans les textes,
   * affichées comme une note supprimée.
   *
   * @param {Object} req - Requête Fastify
   * @param {Object} req.params - Paramètres de la requête
   * @param {number} req.params.id - ID de la note
   * @param {import('fastify').FastifyReply} reply - Réponse Fastify
   * @returns {Promise<{message: string}|{error: string}>} Message de succès, 404 si
   *   la note n'existe pas
   */
  fastify.delete<{ Params: IdParams }>(
    '/notes/:id',
    {
      schema: {
        description: 'Supprime une note, ses mentions restent dans les textes',
        tags: ['Note'],
        params: idParam,
        response: { 200: messageResponse, 404: errorResponse },
      },
    },
    async (req, reply) => {
      const id = Number(req.params.id)
      const { count } = await prisma.note.deleteMany({ where: { id } })
      if (!count) {
        Logger.warn(`Suppression de la note ${id} impossible, note introuvable`)
        reply.code(404)
        return { error: NOT_FOUND }
      }

      Logger.info(`Note ${id} supprimée`)
      return { message: 'Note supprimée' }
    },
  )
}
