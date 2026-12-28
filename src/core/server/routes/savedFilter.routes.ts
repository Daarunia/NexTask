import type { FastifyInstance } from 'fastify'
import Logger from '../../logger.js'
import { prisma } from '../prismaClient.js'
import type { Prisma } from '../../prisma/generated/prisma/client.js'
import { errorResponse, idParam, messageResponse, type IdParams } from '../schemas/common.js'
import { filterCriteriaSchema, savedFilterNameSchema, savedFilterSchema } from '../schemas/savedFilterSchema.js'
import { POSITION_ORDER } from '../helpers/board.helper.js'
import { knownPriorities, knownStatuses, savedFilterInclude, toSavedFilter } from '../helpers/savedFilter.helper.js'
import { type FilterCriteria, hasCriteria, savedFilterKey } from '../../shared/savedFilter.helper.js'

const NAME_TAKEN = 'Un filtre porte déjà ce nom'
const NOT_FOUND = 'Filtre non trouvé'

/**
 * Motif de refus de critères, au-delà de leur schéma : aucun critère (le
 * filtre garderait toutes les tâches), ou un tag inconnu.
 *
 * @param tx Client Prisma de la transaction en cours
 * @param criteria Critères reçus
 * @returns Le motif, `null` si les critères sont valables
 */
async function criteriaProblem(tx: Prisma.TransactionClient, criteria: FilterCriteria): Promise<string | null> {
  if (!hasCriteria(criteria)) return 'Un filtre doit avoir au moins un critère'

  const tagIds = new Set(criteria.tagIds)
  const known = await tx.tag.count({ where: { id: { in: [...tagIds] } } })
  return known === tagIds.size ? null : 'Le filtre désigne un tag inconnu'
}

/**
 * Colonnes d'un filtre pour ses critères, hors tags.
 *
 * @param criteria Critères reçus
 */
function criteriaColumns(criteria: FilterCriteria) {
  return {
    query: criteria.query.trim(),
    statuses: knownStatuses(criteria.statuses).join(','),
    priorities: knownPriorities(criteria.priorities).join(','),
  }
}

/**
 * Liens d'un filtre avec ses tags, sans doublon.
 *
 * @param criteria Critères reçus
 */
function tagLinks(criteria: FilterCriteria): { id: number }[] {
  return [...new Set(criteria.tagIds)].map((id) => ({ id }))
}

/**
 * Vrai si un autre filtre porte déjà ce nom, sans tenir compte de la casse.
 *
 * @param tx Client Prisma de la transaction en cours
 * @param name Nom nettoyé
 * @param ownId Filtre renommé, qui peut garder son nom
 */
async function isNameTaken(tx: Prisma.TransactionClient, name: string, ownId?: number): Promise<boolean> {
  const homonym = await tx.savedFilter.findUnique({ where: { nameKey: savedFilterKey(name) }, select: { id: true } })
  return homonym !== null && homonym.id !== ownId
}

/**
 * Plugin de routes Fastify pour les filtres enregistrés (SavedFilter), communs
 * à tous les tableaux :
 * - GET    /saved-filters      → Liste les filtres dans leur ordre
 * - POST   /saved-filters      → Enregistre un filtre
 * - PATCH  /saved-filters/:id  → Renomme un filtre et/ou remplace ses critères
 * - DELETE /saved-filters/:id  → Supprime un filtre
 *
 * @param fastify Instance de Fastify
 */
export default async function savedFilterRoutes(fastify: FastifyInstance) {
  /**
   * GET /saved-filters
   *
   * Récupère tous les filtres, triés par position puis par id. Un tag supprimé
   * n'y figure plus : un filtre peut n'avoir plus aucun critère.
   *
   * @returns {Promise<Array<Object>>} Tableau d'objets SavedFilter
   */
  fastify.get(
    '/saved-filters',
    {
      schema: {
        description: 'Récupère tous les filtres enregistrés, triés par position',
        tags: ['SavedFilter'],
        response: { 200: { type: 'array', items: savedFilterSchema } },
      },
    },
    async () => {
      const filters = await prisma.savedFilter.findMany({ include: savedFilterInclude, orderBy: POSITION_ORDER })
      return filters.map(toSavedFilter)
    },
  )

  /**
   * POST /saved-filters
   *
   * Enregistre un filtre, en dernier sauf si `position` est donnée (filtre
   * rétabli à sa place après sa suppression). Le nom est nettoyé (trim) et
   * doit être unique sans tenir compte de la casse.
   *
   * @param {Object} req - Requête Fastify
   * @param {Object} req.body - Données du filtre
   * @param {string} req.body.name - Nom du filtre
   * @param {Object} req.body.criteria - Texte, tags, états et priorités, au moins un critère
   * @param {number} [req.body.position] - Position du filtre
   * @param {import('fastify').FastifyReply} reply - Réponse Fastify
   * @returns {Promise<Object|{error: string}>} Filtre créé (201), 400 sans critère ou
   *   avec un tag inconnu, 409 si le nom est déjà pris
   */
  fastify.post(
    '/saved-filters',
    {
      schema: {
        description: 'Enregistre un filtre du tableau sous un nom',
        tags: ['SavedFilter'],
        body: {
          type: 'object',
          properties: {
            name: savedFilterNameSchema,
            criteria: filterCriteriaSchema,
            position: { type: 'integer', minimum: 0 },
          },
          required: ['name', 'criteria'],
        },
        response: {
          201: savedFilterSchema,
          400: errorResponse,
          409: errorResponse,
        },
      },
    },
    async (req, reply) => {
      const body = req.body as { name: string; criteria: FilterCriteria; position?: number }
      const name = body.name.trim()

      // Transaction : le contrôle d'unicité, la position et la création voient le même état
      return prisma.$transaction(async (tx) => {
        const problem = await criteriaProblem(tx, body.criteria)
        if (problem) {
          reply.code(400)
          return { error: problem }
        }
        if (await isNameTaken(tx, name)) {
          reply.code(409)
          return { error: NAME_TAKEN }
        }

        const { _max } = await tx.savedFilter.aggregate({ _max: { position: true } })
        const created = await tx.savedFilter.create({
          data: {
            name,
            nameKey: savedFilterKey(name),
            position: body.position ?? (_max.position ?? -1) + 1,
            ...criteriaColumns(body.criteria),
            tags: { connect: tagLinks(body.criteria) },
          },
          include: savedFilterInclude,
        })

        Logger.info(`Filtre ${created.id} « ${name} » enregistré`)
        reply.code(201)
        return toSavedFilter(created)
      })
    },
  )

  /**
   * PATCH /saved-filters/:id
   *
   * Renomme un filtre et/ou remplace tous ses critères.
   *
   * @param {Object} req - Requête Fastify
   * @param {Object} req.params - Paramètres de la requête
   * @param {number} req.params.id - ID du filtre
   * @param {Object} req.body - Données à mettre à jour (au moins une)
   * @param {string} [req.body.name] - Nouveau nom
   * @param {Object} [req.body.criteria] - Nouveaux critères, au moins un
   * @param {import('fastify').FastifyReply} reply - Réponse Fastify
   * @returns {Promise<Object|{error: string}>} Filtre mis à jour, 400 sans critère ou avec
   *   un tag inconnu, 404 si le filtre n'existe pas, 409 si le nom est déjà pris
   */
  fastify.patch<{ Params: IdParams }>(
    '/saved-filters/:id',
    {
      schema: {
        description: 'Renomme un filtre enregistré et/ou remplace ses critères',
        tags: ['SavedFilter'],
        params: idParam,
        body: {
          type: 'object',
          properties: {
            name: savedFilterNameSchema,
            criteria: filterCriteriaSchema,
          },
          minProperties: 1,
        },
        response: {
          200: savedFilterSchema,
          400: errorResponse,
          404: errorResponse,
          409: errorResponse,
        },
      },
    },
    async (req, reply) => {
      const id = Number(req.params.id)
      const { name, criteria } = req.body as { name?: string; criteria?: FilterCriteria }
      const cleanName = name?.trim()

      // Transaction : les contrôles et l'écriture voient le même état
      return prisma.$transaction(async (tx) => {
        const filter = await tx.savedFilter.findUnique({ where: { id }, select: { id: true } })
        if (!filter) {
          reply.code(404)
          return { error: NOT_FOUND }
        }

        const problem = criteria ? await criteriaProblem(tx, criteria) : null
        if (problem) {
          reply.code(400)
          return { error: problem }
        }
        if (cleanName !== undefined && (await isNameTaken(tx, cleanName, id))) {
          reply.code(409)
          return { error: NAME_TAKEN }
        }

        const updated = await tx.savedFilter.update({
          where: { id },
          data: {
            name: cleanName,
            nameKey: cleanName === undefined ? undefined : savedFilterKey(cleanName),
            ...(criteria && { ...criteriaColumns(criteria), tags: { set: tagLinks(criteria) } }),
          },
          include: savedFilterInclude,
        })

        Logger.info(`Filtre ${id} mis à jour`)
        return toSavedFilter(updated)
      })
    },
  )

  /**
   * DELETE /saved-filters/:id
   *
   * Supprime un filtre enregistré, ses tags restent.
   *
   * @param {Object} req - Requête Fastify
   * @param {Object} req.params - Paramètres de la requête
   * @param {number} req.params.id - ID du filtre
   * @param {import('fastify').FastifyReply} reply - Réponse Fastify
   * @returns {Promise<{message: string}|{error: string}>} Message de succès, 404 si le
   *   filtre n'existe pas
   */
  fastify.delete<{ Params: IdParams }>(
    '/saved-filters/:id',
    {
      schema: {
        description: 'Supprime un filtre enregistré',
        tags: ['SavedFilter'],
        params: idParam,
        response: {
          200: messageResponse,
          404: errorResponse,
        },
      },
    },
    async (req, reply) => {
      const id = Number(req.params.id)
      const { count } = await prisma.savedFilter.deleteMany({ where: { id } })
      if (!count) {
        Logger.warn(`Suppression du filtre ${id} impossible, filtre introuvable`)
        reply.code(404)
        return { error: NOT_FOUND }
      }

      Logger.info(`Filtre ${id} supprimé`)
      return { message: 'Filtre supprimé' }
    },
  )
}
