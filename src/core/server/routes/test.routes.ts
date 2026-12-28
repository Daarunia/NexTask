import type { FastifyInstance } from 'fastify'
import fs from 'node:fs'
import { prisma } from '../prismaClient.js'
import { BACKUPS_PATH } from '../../../main/constants.js'
import { readSeedFiles } from '../../database/seedDatabase.js'
import {
  clearDocumentFiles,
  clearStaleDocumentUploads,
  DOCUMENT_UPLOADS_PATH,
  DOCUMENTS_PATH,
} from '../../database/documentStore.js'
import { getLocale } from '../../../main/i18n.js'
import {
  handleNotificationActivation,
  handleNotificationClick,
  runNotificationCheck,
} from '../../../main/scheduler/notificationScheduler.js'
import { SNOOZE_DELAYS, snoozeArguments, type SnoozeDelay } from '../../../main/scheduler/notificationSnooze.helper.js'
import { runRecurrenceGeneration } from '../../scheduler/recurrenceGeneration.js'
import { runArchivePurge } from '../../scheduler/archivePurge.js'
import { runDatabaseBackup } from '../../scheduler/databaseBackup.js'
import { clearOpenedFolders, FOLDER_KINDS, getOpenedFolders } from '../../../main/system/folders.js'
import { clearOpenedDocumentCopies, clearOpenedDocuments, getOpenedDocuments } from '../../../main/system/documents.js'
import { getDatabaseLocationForTest, resetDatabaseLocationForTest } from '../../../main/system/databaseLocation.js'
import { wasRelaunchRequested } from '../../../main/system/relaunch.js'
import { ABOUT_LINK_KINDS, clearOpenedLinks, getOpenedLinks } from '../../../main/system/about.js'
import { clearOpenedUrls, getOpenedUrls } from '../../../main/system/externalLinks.js'
import { settingsStore } from '../../../main/stores/settings.js'
import { closeQuickAdd, openQuickAdd } from '../../../main/system/quickAdd.js'
import { trayMenuLabels } from '../../../main/system/systemIntegration.js'
import { resetUpdateForTest, simulateUpdateStatus, wasInstallRequested } from '../../../main/system/updater.js'
import { UPDATE_STATES, type UpdateStatus } from '../../shared/update.constants.js'
import Logger from '../../logger.js'
import { FILE_RATE_LIMIT_MAX, RATE_LIMIT_WINDOW } from '../helpers/rateLimit.helper.js'

/**
 * Plugin de routes Fastify réservé aux tests E2E (enregistré uniquement quand
 * l'app tourne avec `--test`).
 *
 * Fournit des endpoints utilitaires pour isoler et piloter les tests :
 * - POST /test/reset              → vide les checklists, les tâches, les séries, les tags, les colonnes et les tableaux
 *                                    puis rejoue les seeds (un seul tableau, sans les tags ni les modèles de checklist par défaut),
 *                                    remet les paramètres à leurs valeurs par défaut, vide le dossier des sauvegardes,
 *                                    oublie les dossiers et les liens ouverts, ferme la fenêtre d'ajout rapide,
 *                                    remet la mise à jour à son état de départ et oublie l'emplacement de la base enregistré
 * - POST /test/run-notifications  → déclenche un passage du planificateur de notifications
 * - POST /test/click-notification → simule le clic sur une notification de rappel (tâches annoncées en corps)
 * - POST /test/snooze-notification → simule un bouton de report d'une notification de rappel
 * - POST /test/run-recurrences    → déclenche un passage de la génération des tâches récurrentes
 * - POST /test/run-archive-purge  → déclenche un passage de la purge des tâches archivées
 * - POST /test/run-backup         → déclenche un passage de la sauvegarde automatique de la base
 * - GET  /test/opened-folders     → dossiers dont l'ouverture a été demandée (simulée en test)
 * - GET  /test/opened-documents   → documents dont l'ouverture a été demandée (copie écrite, rien ne s'ouvre en test)
 * - GET  /test/database-location  → emplacement de la base enregistré et redémarrage demandé (simulé en test)
 * - GET  /test/relaunch           → indique si un redémarrage de l'app a été demandé (simulé en test)
 * - GET  /test/opened-links       → liens « À propos » dont l'ouverture a été demandée (simulée en test)
 * - GET  /test/opened-urls        → liens cliqués dans une page, envoyés au navigateur par défaut (simulé en test)
 * - POST /test/open-quick-add     → ouvre la fenêtre d'ajout rapide (le raccourci global n'est pas enregistré en test)
 * - POST /test/update-status      → impose un état de la mise à jour automatique (désactivée en test)
 * - GET  /test/update-install     → indique si l'installation de la mise à jour a été demandée (simulée en test)
 * - GET  /test/tray-menu          → libellés du menu de l'icône de la zone de notification (non créée en test)
 * - GET  /test/task-checklists    → nombre de checklists de tâches et de leurs points en base (contrôle de la cascade)
 * - GET  /test/task-documents     → lignes de documents, fichiers et envois en cours du dossier des documents
 * - POST /test/document-row       → crée une ligne de document sans fichier ni limite
 * - POST /test/clear-document-uploads → retire les envois de documents interrompus, comme au démarrage
 *
 * @param fastify Instance de Fastify
 */
export default async function testRoutes(fastify: FastifyInstance) {
  /**
   * POST /test/reset
   *
   * Remet la base dans un état propre et déterministe : suppression de toutes
   * les checklists (modèles compris), de toutes les tâches, de tous les tags, de
   * toutes les colonnes puis de tous les tableaux, et réapplication des seeds
   * initiaux (source unique de vérité : les fichiers .sql du dossier seeds). La
   * seed du tableau par défaut en recrée un seul, d'un nouvel id à chaque reset.
   *
   * Les tags et les modèles de checklist par défaut sont retirés ensuite, les
   * tests partant de listes vides, sauf si `seedTags` ou `seedTemplates` est demandé.
   *
   * @param {Object} req - Requête Fastify
   * @param {Object} req.query - Paramètres de requête
   * @param {boolean} [req.query.seedTags] - Conserve les tags par défaut (défaut : false)
   * @param {boolean} [req.query.seedTemplates] - Conserve les modèles de checklist par défaut (défaut : false)
   * @returns {Promise<{message: string}>} Confirmation du reset
   */
  fastify.post(
    '/test/reset',
    {
      config: { rateLimit: { max: FILE_RATE_LIMIT_MAX, timeWindow: RATE_LIMIT_WINDOW } },
      schema: {
        description: 'Remet la base de test à zéro (tests E2E uniquement)',
        tags: ['Test'],
        // En query plutôt qu'en corps : le reset est le plus souvent appelé sans corps
        querystring: {
          type: 'object',
          properties: {
            seedTags: { type: 'boolean' },
            seedTemplates: { type: 'boolean' },
          },
        },
        response: {
          200: {
            type: 'object',
            properties: { message: { type: 'string' } },
          },
        },
      },
    },
    async (req) => {
      const { seedTags, seedTemplates } = req.query as { seedTags?: boolean; seedTemplates?: boolean }

      // Ordre important, car les checklists référencent les tâches, les tâches
      // les séries et les colonnes, les séries les colonnes (clés étrangères).
      // Les checklists des tâches partiraient en cascade, pas les modèles (sans
      // tâche), d'où leur suppression explicite. Les points suivent en cascade
      await prisma.checklist.deleteMany()
      await prisma.task.deleteMany()
      await prisma.recurrence.deleteMany()
      // Les liens tâche-tag sont déjà partis en cascade avec les tâches
      await prisma.tag.deleteMany()
      await prisma.stage.deleteMany()
      // Tableaux en dernier, car les colonnes les référencent
      await prisma.board.deleteMany()
      // Notes indépendantes des autres tables, leurs mentions sont du texte
      await prisma.note.deleteMany()
      // Filtres enregistrés, leurs liens avec les tags étant partis avec ceux-ci
      await prisma.savedFilter.deleteMany()

      // Paramètres remis à leurs valeurs par défaut (fichier config.test dédié),
      // relus par le renderer au rechargement qui suit le reset. Avant les
      // seeds, pour qu'elles suivent la langue par défaut et non celle d'un test précédent
      settingsStore.clear()

      // Rejoue les seeds initiaux (mêmes fichiers .sql que le boot)
      for (const { sql } of readSeedFiles(getLocale())) {
        // Exécute chaque instruction du fichier SQL individuellement
        const statements = sql
          .split(';')
          .map((s) => s.trim())
          .filter((s) => s.length > 0)

        for (const statement of statements) {
          await prisma.$executeRawUnsafe(statement)
        }
      }

      // Les tests partent d'une liste de tags vide, sauf demande explicite
      if (!seedTags) await prisma.tag.deleteMany()
      // De même pour les modèles de checklist, leurs points suivant en cascade.
      // Aucune checklist de tâche n'existe encore à ce stade
      if (!seedTemplates) await prisma.checklist.deleteMany({ where: { taskId: null } })

      // Sauvegardes des tests précédents retirées (dossier propre au mode test)
      fs.rmSync(BACKUPS_PATH, { recursive: true, force: true })

      // Fichiers des documents des tests précédents, leurs lignes étant parties avec les tâches
      await clearDocumentFiles()

      // Ouvertures de dossiers et de liens des tests précédents oubliées
      clearOpenedFolders()
      clearOpenedDocuments()
      await clearOpenedDocumentCopies()
      clearOpenedLinks()
      clearOpenedUrls()

      // Fenêtre d'ajout rapide laissée ouverte par un test précédent
      closeQuickAdd()

      // Mise à jour simulée par un test précédent
      resetUpdateForTest()

      // Emplacement de la base enregistré et redémarrage demandé par un test précédent
      resetDatabaseLocationForTest()

      Logger.info('Base de test réinitialisée')
      return { message: 'Base de test réinitialisée' }
    },
  )

  /**
   * POST /test/run-notifications
   *
   * Déclenche manuellement un passage du planificateur de notifications
   * (`runNotificationCheck`) pour un comportement déterministe en test, le cron
   * automatique étant désactivé en mode `--test`.
   *
   * @param {Object} req - Requête Fastify
   * @param {Object} [req.body] - Corps optionnel
   * @param {string} [req.body.now] - Horodatage de référence ISO (défaut : maintenant)
   * @returns {Promise<{count: number, shown: boolean, style: string|null, title: string|null}>} Nombre de tâches
   *   notifiées, envoi ou non de la notification OS, son style (`reminder` ou `default`) et son titre (null sans envoi)
   */
  fastify.post(
    '/test/run-notifications',
    {
      schema: {
        description: 'Déclenche un passage du planificateur de notifications (tests E2E uniquement)',
        tags: ['Test'],
        body: {
          type: 'object',
          properties: { now: { type: 'string', format: 'date-time' } },
        },
        response: {
          200: {
            type: 'object',
            properties: {
              count: { type: 'integer' },
              shown: { type: 'boolean' },
              style: { type: ['string', 'null'] },
              title: { type: ['string', 'null'] },
            },
          },
        },
      },
    },
    async (req) => {
      const body = (req.body ?? {}) as { now?: string }
      const now = body.now ? new Date(body.now) : new Date()
      return runNotificationCheck(now)
    },
  )

  /**
   * POST /test/click-notification
   *
   * Simule le clic sur une notification de rappel, qu'un test ne peut pas
   * cliquer : même traitement que le clic réel (fenêtre principale ramenée,
   * tâche ouverte si elle est seule annoncée).
   *
   * @param {Object} req - Requête Fastify
   * @param {Object} req.body - Corps de la requête
   * @param {number[]} req.body.taskIds - Ids des tâches annoncées par la notification
   * @returns {Promise<{message: string}>} Confirmation du clic
   */
  fastify.post(
    '/test/click-notification',
    {
      schema: {
        description: 'Simule le clic sur une notification de rappel (tests E2E uniquement)',
        tags: ['Test'],
        body: {
          type: 'object',
          properties: { taskIds: { type: 'array', items: { type: 'integer' } } },
          required: ['taskIds'],
        },
        response: {
          200: {
            type: 'object',
            properties: { message: { type: 'string' } },
          },
        },
      },
    },
    async (req) => {
      const { taskIds } = req.body as { taskIds: number[] }
      handleNotificationClick(taskIds)
      return { message: 'Notification cliquée' }
    },
  )

  /**
   * POST /test/snooze-notification
   *
   * Simule le clic sur un bouton de report d'une notification de rappel : même
   * traitement que l'activation transmise par Windows, arguments compris.
   *
   * @param {Object} req - Requête Fastify
   * @param {Object} req.body - Corps de la requête
   * @param {string} req.body.notifiedAt - Horodatage ISO du rappel (`notifiedAt` des tâches annoncées)
   * @param {string} req.body.delay - Report choisi (`tenMinutes`, `oneHour` ou `tomorrow`)
   * @param {string} [req.body.now] - Moment du clic ISO (défaut : maintenant)
   * @returns {Promise<{count: number}>} Nombre de tâches reportées
   */
  fastify.post(
    '/test/snooze-notification',
    {
      schema: {
        description: "Simule un bouton de report d'une notification de rappel (tests E2E uniquement)",
        tags: ['Test'],
        body: {
          type: 'object',
          properties: {
            notifiedAt: { type: 'string', format: 'date-time' },
            delay: { type: 'string', enum: SNOOZE_DELAYS },
            now: { type: 'string', format: 'date-time' },
          },
          required: ['notifiedAt', 'delay'],
        },
        response: {
          200: {
            type: 'object',
            properties: { count: { type: 'integer' } },
          },
        },
      },
    },
    async (req) => {
      const { notifiedAt, delay, now } = req.body as { notifiedAt: string; delay: SnoozeDelay; now?: string }
      const args = snoozeArguments(delay, new Date(notifiedAt))
      return { count: await handleNotificationActivation(args, now ? new Date(now) : new Date()) }
    },
  )

  /**
   * POST /test/run-recurrences
   *
   * Déclenche manuellement un passage de la génération des tâches récurrentes
   * (`runRecurrenceGeneration`), le planificateur étant désactivé en mode
   * `--test`. Les tâches créées sont transmises à la fenêtre principale, comme
   * en temps normal.
   *
   * @param {Object} req - Requête Fastify
   * @param {Object} [req.body] - Corps optionnel
   * @param {string} [req.body.now] - Horodatage de référence ISO (défaut : maintenant)
   * @returns {Promise<{created: number, skipped: number, ended: number, waiting: number}>} Occurrences
   *   créées, dates sautées, séries terminées et séries en attente d'une colonne
   */
  fastify.post(
    '/test/run-recurrences',
    {
      schema: {
        description: 'Déclenche un passage de la génération des tâches récurrentes (tests E2E uniquement)',
        tags: ['Test'],
        body: {
          type: 'object',
          properties: { now: { type: 'string', format: 'date-time' } },
        },
        response: {
          200: {
            type: 'object',
            properties: {
              created: { type: 'integer' },
              skipped: { type: 'integer' },
              ended: { type: 'integer' },
              waiting: { type: 'integer' },
            },
          },
        },
      },
    },
    async (req) => {
      const body = (req.body ?? {}) as { now?: string }
      const now = body.now ? new Date(body.now) : new Date()
      return runRecurrenceGeneration(now)
    },
  )

  /**
   * POST /test/run-archive-purge
   *
   * Déclenche manuellement un passage de la purge des tâches archivées
   * (`runArchivePurge`), la maintenance quotidienne étant désactivée en mode
   * `--test`.
   *
   * @param {Object} req - Requête Fastify
   * @param {Object} [req.body] - Corps optionnel
   * @param {string} [req.body.now] - Horodatage de référence ISO (défaut : maintenant)
   * @returns {Promise<{enabled: boolean, count: number}>} Purge activée ou non, nombre de tâches supprimées
   */
  fastify.post(
    '/test/run-archive-purge',
    {
      schema: {
        description: 'Déclenche un passage de la purge des tâches archivées (tests E2E uniquement)',
        tags: ['Test'],
        body: {
          type: 'object',
          properties: { now: { type: 'string', format: 'date-time' } },
        },
        response: {
          200: {
            type: 'object',
            properties: {
              enabled: { type: 'boolean' },
              count: { type: 'integer' },
            },
          },
        },
      },
    },
    async (req) => {
      const body = (req.body ?? {}) as { now?: string }
      const now = body.now ? new Date(body.now) : new Date()
      return runArchivePurge(now)
    },
  )

  /**
   * POST /test/run-backup
   *
   * Déclenche manuellement un passage de la sauvegarde automatique de la base
   * (`runDatabaseBackup`), la maintenance quotidienne étant désactivée en mode
   * `--test`.
   *
   * @param {Object} req - Requête Fastify
   * @param {Object} [req.body] - Corps optionnel
   * @param {string} [req.body.now] - Horodatage de référence ISO, qui date la sauvegarde (défaut : maintenant)
   * @returns {Promise<{enabled: boolean, created: string|null, backups: string[], directory: string}>}
   *   Sauvegarde activée ou non, fichier écrit par ce passage, sauvegardes présentes (de la plus
   *   récente à la plus ancienne) et dossier des sauvegardes
   */
  fastify.post(
    '/test/run-backup',
    {
      schema: {
        description: 'Déclenche un passage de la sauvegarde automatique de la base (tests E2E uniquement)',
        tags: ['Test'],
        body: {
          type: 'object',
          properties: { now: { type: 'string', format: 'date-time' } },
        },
        response: {
          200: {
            type: 'object',
            properties: {
              enabled: { type: 'boolean' },
              created: { type: ['string', 'null'] },
              backups: { type: 'array', items: { type: 'string' } },
              directory: { type: 'string' },
            },
          },
        },
      },
    },
    async (req) => {
      const body = (req.body ?? {}) as { now?: string }
      const now = body.now ? new Date(body.now) : new Date()
      return runDatabaseBackup(now)
    },
  )

  /**
   * GET /test/opened-folders
   *
   * Dossiers dont l'ouverture a été demandée depuis le dernier reset, dans
   * l'ordre. En mode test, l'IPC `folders:open` ne fait que les noter, sans
   * ouvrir l'explorateur de fichiers.
   *
   * @returns {Promise<Array<{kind: string, path: string}>>} Dossier (`data`, `database` ou `logs`) et son chemin absolu
   */
  fastify.get(
    '/test/opened-folders',
    {
      schema: {
        description: "Dossiers dont l'ouverture a été demandée (tests E2E uniquement)",
        tags: ['Test'],
        response: {
          200: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                kind: { type: 'string', enum: [...FOLDER_KINDS] },
                path: { type: 'string' },
              },
            },
          },
        },
      },
    },
    async () => getOpenedFolders(),
  )

  /**
   * GET /test/opened-documents
   *
   * Documents dont l'ouverture a été demandée depuis le dernier reset, dans
   * l'ordre. En mode test, l'IPC `documents:open` écrit la copie temporaire
   * mais ne la confie pas à l'application par défaut.
   *
   * @returns {Promise<Array<{name: string, path: string}>>} Nom du document et chemin de sa copie
   */
  fastify.get(
    '/test/opened-documents',
    {
      schema: {
        description: "Documents dont l'ouverture a été demandée (tests E2E uniquement)",
        tags: ['Test'],
        response: {
          200: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                path: { type: 'string' },
              },
            },
          },
        },
      },
    },
    async () => getOpenedDocuments(),
  )

  /**
   * GET /test/database-location
   *
   * Emplacement de la base enregistré depuis le dernier reset, et redémarrage
   * demandé ou non. En mode test, un changement d'emplacement est enregistré
   * mais l'app ne redémarre pas : elle garde sa base de test.
   *
   * @returns {Promise<{storedPath: string|null, relaunchRequested: boolean}>} Chemin enregistré
   *   (null pour l'emplacement par défaut) et demande de redémarrage
   */
  fastify.get(
    '/test/database-location',
    {
      schema: {
        description: 'Emplacement de la base enregistré et redémarrage demandé (tests E2E uniquement)',
        tags: ['Test'],
        response: {
          200: {
            type: 'object',
            properties: {
              storedPath: { type: ['string', 'null'] },
              relaunchRequested: { type: 'boolean' },
            },
          },
        },
      },
    },
    async () => getDatabaseLocationForTest(),
  )

  /**
   * GET /test/relaunch
   *
   * Indique si un redémarrage de l'app a été demandé depuis le dernier reset
   * (paramètre lu au lancement, emplacement de la base). En mode test, l'app ne
   * redémarre jamais : la demande est seulement notée.
   *
   * @returns {Promise<{requested: boolean}>} Redémarrage demandé ou non
   */
  fastify.get(
    '/test/relaunch',
    {
      schema: {
        description: "Redémarrage de l'app demandé ou non (tests E2E uniquement)",
        tags: ['Test'],
        response: {
          200: {
            type: 'object',
            properties: { requested: { type: 'boolean' } },
          },
        },
      },
    },
    async () => ({ requested: wasRelaunchRequested() }),
  )

  /**
   * GET /test/opened-links
   *
   * Liens de la section « À propos » dont l'ouverture a été demandée depuis le
   * dernier reset, dans l'ordre. En mode test, l'IPC `about:open` ne fait que
   * les noter, sans ouvrir le navigateur.
   *
   * @returns {Promise<Array<{kind: string, url: string}>>} Lien (`releases` ou `notices`) et son adresse
   */
  fastify.get(
    '/test/opened-links',
    {
      schema: {
        description: "Liens « À propos » dont l'ouverture a été demandée (tests E2E uniquement)",
        tags: ['Test'],
        response: {
          200: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                kind: { type: 'string', enum: [...ABOUT_LINK_KINDS] },
                url: { type: 'string' },
              },
            },
          },
        },
      },
    },
    async () => getOpenedLinks(),
  )

  /**
   * GET /test/opened-urls
   *
   * Liens cliqués dans une page de l'app (description Markdown d'une tâche)
   * depuis le dernier reset, dans l'ordre. En mode test, ils ne sont que notés,
   * sans ouvrir le navigateur.
   *
   * @returns {Promise<string[]>} Adresses des liens
   */
  fastify.get(
    '/test/opened-urls',
    {
      schema: {
        description: "Liens cliqués dans une page dont l'ouverture a été demandée (tests E2E uniquement)",
        tags: ['Test'],
        response: {
          200: { type: 'array', items: { type: 'string' } },
        },
      },
    },
    async () => getOpenedUrls(),
  )

  /**
   * GET /test/tray-menu
   *
   * Libellés du menu de l'icône de la zone de notification, dans la langue de
   * l'interface. L'icône n'est jamais créée en mode test.
   *
   * @returns {Promise<string[]>} Libellés, dans l'ordre du menu
   */
  fastify.get(
    '/test/tray-menu',
    {
      schema: {
        description: "Libellés du menu de l'icône de la zone de notification (tests E2E uniquement)",
        tags: ['Test'],
        response: {
          200: { type: 'array', items: { type: 'string' } },
        },
      },
    },
    async () => trayMenuLabels(),
  )

  /**
   * POST /test/open-quick-add
   *
   * Ouvre la fenêtre d'ajout rapide, comme le raccourci global (jamais
   * enregistré en mode test, il le serait pour toute la machine).
   *
   * @returns {Promise<{message: string}>} Confirmation de l'ouverture
   */
  fastify.post(
    '/test/open-quick-add',
    {
      schema: {
        description: "Ouvre la fenêtre d'ajout rapide (tests E2E uniquement)",
        tags: ['Test'],
        response: {
          200: {
            type: 'object',
            properties: { message: { type: 'string' } },
          },
        },
      },
    },
    async () => {
      openQuickAdd()
      return { message: "Fenêtre d'ajout rapide ouverte" }
    },
  )

  /**
   * POST /test/update-status
   *
   * Impose un état de la mise à jour automatique, envoyé aux fenêtres comme
   * en temps normal. electron-updater n'est jamais lancé en mode test.
   *
   * @param {Object} req - Requête Fastify
   * @param {Object} req.body - État simulé (`state`, `version`, `percent`)
   * @returns {Promise<{message: string}>} Confirmation
   */
  fastify.post(
    '/test/update-status',
    {
      schema: {
        description: 'Impose un état de la mise à jour automatique (tests E2E uniquement)',
        tags: ['Test'],
        body: {
          type: 'object',
          properties: {
            state: { type: 'string', enum: [...UPDATE_STATES] },
            version: { type: 'string' },
            percent: { type: 'number' },
          },
          required: ['state'],
        },
        response: {
          200: {
            type: 'object',
            properties: { message: { type: 'string' } },
          },
        },
      },
    },
    async (req) => {
      simulateUpdateStatus(req.body as UpdateStatus)
      return { message: 'État de la mise à jour imposé' }
    },
  )

  /**
   * GET /test/update-install
   *
   * Indique si l'installation de la mise à jour a été demandée depuis le
   * dernier reset. En mode test, l'IPC `update:install` ne fait que le noter.
   *
   * @returns {Promise<{requested: boolean}>} Installation demandée
   */
  fastify.get(
    '/test/update-install',
    {
      schema: {
        description: 'Installation de la mise à jour demandée (tests E2E uniquement)',
        tags: ['Test'],
        response: {
          200: {
            type: 'object',
            properties: { requested: { type: 'boolean' } },
          },
        },
      },
    },
    async () => ({ requested: wasInstallRequested() }),
  )

  /**
   * GET /test/task-checklists
   *
   * Compte les checklists de tâches (modèles exclus) et leurs points en base,
   * orphelins compris. Aucune route ne liste les checklists sans leur tâche,
   * c'est donc le seul moyen de vérifier que la suppression d'une tâche les
   * emporte (cascade, clés étrangères actives).
   *
   * @returns {Promise<{checklists: number, items: number}>} Nombre de checklists de tâches et de leurs points
   */
  fastify.get(
    '/test/task-checklists',
    {
      schema: {
        description: 'Nombre de checklists de tâches et de leurs points en base (tests E2E uniquement)',
        tags: ['Test'],
        response: {
          200: {
            type: 'object',
            properties: {
              checklists: { type: 'integer' },
              items: { type: 'integer' },
            },
          },
        },
      },
    },
    async () => {
      const taskChecklist = { taskId: { not: null } }
      const [checklists, items] = await prisma.$transaction([
        prisma.checklist.count({ where: taskChecklist }),
        prisma.checklistItem.count({ where: { checklist: taskChecklist } }),
      ])
      return { checklists, items }
    },
  )

  /**
   * GET /test/task-documents
   *
   * Compte les lignes de documents et les fichiers du dossier des documents :
   * c'est le seul moyen de vérifier qu'une suppression emporte bien le fichier.
   *
   * @returns {Promise<{documents: number, files: number, uploads: number, directory: string}>} Lignes,
   *   fichiers, envois en cours et dossier des documents
   */
  fastify.get(
    '/test/task-documents',
    {
      config: { rateLimit: { max: FILE_RATE_LIMIT_MAX, timeWindow: RATE_LIMIT_WINDOW } },
      schema: {
        description: 'Lignes et fichiers des documents (tests E2E uniquement)',
        tags: ['Test'],
        response: {
          200: {
            type: 'object',
            properties: {
              documents: { type: 'integer' },
              files: { type: 'integer' },
              uploads: { type: 'integer' },
              directory: { type: 'string' },
            },
          },
        },
      },
    },
    async () => {
      const entries = fs.existsSync(DOCUMENTS_PATH)
        ? fs.readdirSync(DOCUMENTS_PATH, { recursive: true, withFileTypes: true })
        : []
      const stored = entries.filter((entry) => entry.isFile())
      const uploads = stored.filter((entry) => entry.parentPath === DOCUMENT_UPLOADS_PATH).length
      return {
        documents: await prisma.document.count(),
        files: stored.length - uploads,
        uploads,
        directory: DOCUMENTS_PATH,
      }
    },
  )

  /**
   * POST /test/document-row
   *
   * Crée une ligne de document sans fichier ni limite : tailles impossibles à
   * écrire dans un test (somme au-delà de 2 Go), ou empreinte hors format.
   *
   * @param {Object} req - Requête Fastify
   * @param {Object} req.body - Tâche, taille et empreinte du document
   * @returns {Promise<{id: number}>} Id du document
   */
  fastify.post(
    '/test/document-row',
    {
      schema: {
        description: 'Crée une ligne de document sans fichier (tests E2E uniquement)',
        tags: ['Test'],
        body: {
          type: 'object',
          properties: {
            taskId: { type: 'integer' },
            size: { type: 'integer' },
            sha256: { type: 'string' },
          },
          required: ['taskId', 'size', 'sha256'],
        },
        response: { 200: { type: 'object', properties: { id: { type: 'integer' } } } },
      },
    },
    async (req) => {
      const { taskId, size, sha256 } = req.body as { taskId: number; size: number; sha256: string }
      return prisma.document.create({ data: { taskId, size, sha256, name: 'ligne.bin' }, select: { id: true } })
    },
  )

  /**
   * POST /test/clear-document-uploads
   *
   * Déclenche le retrait des envois interrompus, fait au démarrage de l'app.
   *
   * @param {Object} req - Requête Fastify
   * @param {Object} [req.body] - Corps optionnel
   * @param {string} [req.body.now] - Horodatage de référence ISO (défaut : maintenant)
   * @returns {Promise<{removed: number}>} Nombre de fichiers temporaires retirés
   */
  fastify.post(
    '/test/clear-document-uploads',
    {
      schema: {
        description: 'Retire les envois de documents interrompus (tests E2E uniquement)',
        tags: ['Test'],
        body: {
          type: 'object',
          properties: { now: { type: 'string', format: 'date-time' } },
        },
        response: { 200: { type: 'object', properties: { removed: { type: 'integer' } } } },
      },
    },
    async (req) => {
      const body = (req.body ?? {}) as { now?: string }
      return { removed: await clearStaleDocumentUploads(body.now ? new Date(body.now) : new Date()) }
    },
  )
}
