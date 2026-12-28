import type { FastifyInstance } from 'fastify'
import { claimDueReminders, snoozeReminders } from '../../scheduler/reminders.js'
import { coreRuntime } from '../../runtime.js'

/**
 * Rappels des tâches échues, pour un client qui ne tourne pas à côté de la
 * base (NexTask Client) : il les réclame chaque minute et les affiche. L'app
 * locale appelle directement `claimDueReminders()`, sans passer par HTTP.
 *
 * Une tâche réclamée est marquée notifiée : avec plusieurs clients sur le même
 * serveur, le premier qui la réclame l'affiche, les autres ne la voient pas.
 *
 * - POST /reminders/claim  → réclame les rappels échus
 * - POST /reminders/snooze → reporte un rappel affiché
 *
 * @param fastify Instance de Fastify
 */
export default async function reminderRoutes(fastify: FastifyInstance) {
  /**
   * POST /reminders/claim
   *
   * Tâches dont la date de début est passée, pas encore notifiées ni archivées,
   * ou dont le rappel reporté est atteint, marquées notifiées dans la foulée.
   *
   * @param {Object} [req.body] - Corps optionnel
   * @param {string} [req.body.now] - Horodatage de référence ISO, suivi en mode test seulement
   *   (les tests E2E du client rappellent des tâches datées dans le futur)
   * @returns {Promise<{id: number, title: string, notifiedAt: string}[]>} Tâches réclamées, avec
   *   l'horodatage du rappel (à renvoyer pour un report), vide s'il n'y en a aucune
   */
  fastify.post(
    '/reminders/claim',
    {
      schema: {
        description: 'Réclame les rappels échus, marqués notifiés (le premier client qui les réclame les affiche)',
        tags: ['Reminder'],
        body: {
          type: ['object', 'null'],
          properties: { now: { type: 'string', format: 'date-time' } },
        },
        response: {
          200: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'integer' },
                title: { type: 'string' },
                notifiedAt: { type: 'string', format: 'date-time' },
              },
              required: ['id', 'title', 'notifiedAt'],
            },
          },
        },
      },
    },
    async (req) => {
      const { now } = (req.body ?? {}) as { now?: string }
      return claimDueReminders(now && coreRuntime().isTest ? new Date(now) : new Date())
    },
  )

  /**
   * POST /reminders/snooze
   *
   * Reporte le rappel des tâches annoncées ensemble, sans toucher à leur date
   * de début (cf. snoozeReminders).
   *
   * @param {Object} req.body - Corps de la requête
   * @param {string} req.body.notifiedAt - Horodatage du rappel, rendu par POST /reminders/claim
   * @param {string} req.body.remindAt - Date du prochain rappel
   * @returns {Promise<{count: number}>} Nombre de tâches reportées
   */
  fastify.post(
    '/reminders/snooze',
    {
      schema: {
        description: "Reporte le rappel des tâches annoncées ensemble, désignées par l'horodatage de ce rappel",
        tags: ['Reminder'],
        body: {
          type: 'object',
          properties: {
            notifiedAt: { type: 'string', format: 'date-time' },
            remindAt: { type: 'string', format: 'date-time' },
          },
          required: ['notifiedAt', 'remindAt'],
        },
        response: {
          200: { type: 'object', properties: { count: { type: 'integer' } }, required: ['count'] },
        },
      },
    },
    async (req) => {
      const { notifiedAt, remindAt } = req.body as { notifiedAt: string; remindAt: string }
      return { count: await snoozeReminders(new Date(notifiedAt), new Date(remindAt)) }
    },
  )
}
