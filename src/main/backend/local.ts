import fs from 'node:fs'
import { BrowserWindow, dialog, ipcMain } from 'electron'
import type { FastifyInstance } from 'fastify'
import Logger from 'electron-log'
import { setLogger } from '../../core/logger.js'
import { DOCS_PREFIX, getApiUrl, startServer } from '../../core/server/index.js'
import { registerApiAccess, type ApiAccess } from '../../core/server/helpers/apiAccess.helper.js'
import { generateToken } from '../../core/server/helpers/auth.helper.js'
import type { iconFrom, McpIcon } from '../../core/server/mcp/server.js'
import { setupDatabase } from '../../core/database/setupDatabase.js'
import { applySeeds } from '../../core/database/seedDatabase.js'
import { claimDueReminders, snoozeReminders } from '../../core/scheduler/reminders.js'
import { onOccurrencesCreated, runRecurrenceGeneration } from '../../core/scheduler/recurrenceGeneration.js'
import { startMaintenanceScheduler, stopMaintenanceScheduler } from '../../core/scheduler/maintenanceScheduler.js'
import { EDITION_CAPABILITIES } from '../../core/shared/edition.constants.js'
import { API_PORT, DATA_PATH, DEV_RENDERER_URL, IS_DEV, IS_TEST, staticAsset, TEST_API_TOKEN } from '../constants.js'
import { setupCoreRuntime } from '../coreRuntime.js'
import { DB_PATH } from '../database/location.js'
import { getLocale, t } from '../i18n.js'
import {
  ensureDatabaseAvailable,
  getDatabaseLocation,
  getDatabaseLocationForTest,
  moveDatabase,
  openDatabase,
  resetDatabaseLocationForTest,
  showDatabaseFailure,
  useDefaultDatabase,
} from '../system/databaseLocation.js'
import { setFolderPaths } from '../system/folders.js'
import type { Backend, McpHost } from './backend.js'
import path from 'node:path'

/**
 * Backend de NexTask : l'API Fastify et la base SQLite embarquées dans l'app,
 * comme avant les éditions. Chargé par main.ts (import dynamique) dans
 * l'édition locale seulement, avec les modules de la base qu'il est seul à
 * importer (database/location.ts, system/databaseLocation.ts).
 */

// Journaux de core (serveur, base, schedulers) dans electron-log, avant tout
// appel à core : sans ce branchement, ses messages seraient ignorés
setLogger(Logger)

// Environnement de core (chemins, réglages), avant tout appel à core (base, serveur, schedulers)
setupCoreRuntime()

// Dossiers ouverts depuis les Paramètres : données de l'app et dossier de la base
setFolderPaths({ data: DATA_PATH, database: path.dirname(DB_PATH) })

/**
 * Prépare la base : emplacement disponible, migrations, seeds dans la langue de
 * l'interface. Un échec est montré à l'utilisateur (sauf en test).
 *
 * @returns Faux si l'app doit quitter
 */
async function prepareDatabase(): Promise<boolean> {
  // Base hors de l'emplacement par défaut : présente et libre, sinon
  // l'utilisateur en décide (l'app peut alors quitter ou redémarrer)
  if (!(await ensureDatabaseAvailable())) return false

  try {
    setupDatabase()
    applySeeds(getLocale())
    return true
  } catch (err) {
    // La migration ou la seed fautive a été annulée : on n'ouvre pas l'app sur
    // une base qui ne correspond pas au code (une base déplacée propose de
    // revenir à l'emplacement par défaut)
    Logger.error('Erreur du lancement des migrations ou des seeds :', err)
    if (!IS_TEST) await showDatabaseFailure(`${t('startup.databaseFailed')}\n\n${err}`)
    return false
  }
}

// API locale à l'écoute, appelée sans réseau par le serveur MCP
let apiServer: FastifyInstance | null = null

// Jeton de l'API locale, exigé de tous les appelants (cf. registerApiAccess) :
// aléatoire à chaque lancement, imposé par les tests E2E qui appellent l'API
const apiToken = TEST_API_TOKEN ?? generateToken()

/** En-têtes d'un appel à l'API locale : le jeton. */
function apiHeaders(): { authorization: string } {
  return { authorization: `Bearer ${apiToken}` }
}

/**
 * Démarre l'API locale : port fixe en dev et en test, libre en prod. Seul le
 * serveur Vite a une origine à autoriser (le renderer packagé est en file://).
 * Elle n'écoute que la machine, et contrôle l'hôte et le jeton avant toute route.
 *
 * @returns Faux si l'API n'a pas démarré (port déjà pris en dev ou en test)
 */
async function startLocalServer(): Promise<boolean> {
  try {
    let access: ApiAccess | undefined
    apiServer = await startServer({
      port: API_PORT,
      corsOrigins: DEV_RENDERER_URL ? [DEV_RENDERER_URL] : [],
      setup: (fastify) => {
        access = registerApiAccess(fastify, { token: apiToken, publicPrefixes: IS_DEV ? [DOCS_PREFIX] : [] })
      },
    })
    // Port connu une fois à l'écoute : aucun hôte n'est accepté avant
    access?.setPort(Number(new URL(getApiUrl()).port))
    // Demandé par les essais d'appel de la documentation
    if (IS_DEV) Logger.info(`Jeton de l'API : ${apiToken}`)
    return true
  } catch (err) {
    // Sans serveur, la fenêtre n'aurait aucune donnée (ou celles du logiciel
    // qui occupe le port) : on n'ouvre pas l'app
    Logger.error('Erreur au démarrage du serveur Fastify :', err)
    if (!IS_TEST) dialog.showErrorBox(t('startup.errorTitle'), `${t('startup.serverFailed')}\n\n${err}`)
    return false
  }
}

// Icônes de l'app, lues une fois
let icons: McpIcon[] | null = null

/**
 * Icônes de l'app annoncées aux assistants : vectorielle, et PNG pour les
 * clients qui ne lisent que ce format. Une icône absente (build de dev sans
 * fichiers statiques) est omise.
 *
 * @param toIcon Fabrique d'icône du serveur MCP, importé à la demande
 */
function appIcons(toIcon: typeof iconFrom): McpIcon[] {
  icons ??= [
    { name: 'icon.svg', mimeType: 'image/svg+xml', sizes: ['any'] },
    { name: 'icon-256.png', mimeType: 'image/png', sizes: ['256x256'] },
  ].flatMap(({ name, mimeType, sizes }) => {
    const file = staticAsset(name)
    return file ? [toIcon(fs.readFileSync(file), mimeType, sizes)] : []
  })
  return icons
}

/**
 * Accès MCP sur l'API locale, appelée par inject() (cf. core/server/mcp). Le
 * serveur (SDK MCP et zod) n'est importé qu'à son démarrage : l'accès est
 * désactivé par défaut, l'app n'en garde alors rien en mémoire.
 */
const localMcp: McpHost = {
  generateToken,
  async start(options) {
    if (!apiServer) throw new Error('API locale pas encore démarrée')
    const [{ startMcpServer }, { iconFrom }] = await Promise.all([
      import('../../core/server/mcp/index.js'),
      import('../../core/server/mcp/server.js'),
    ])
    return startMcpServer({
      ...options,
      target: apiServer,
      // Hôte du serveur compris : inject() poserait sinon `Host: localhost:80`, refusé
      targetHeaders: { ...apiHeaders(), host: new URL(getApiUrl()).host },
      icons: appIcons(iconFrom),
    })
  },
}

const localBackend: Backend = {
  capabilities: EDITION_CAPABILITIES.local,

  async start(listeners) {
    if (!(await prepareDatabase())) return false
    if (!(await startLocalServer())) return false

    // Occurrences des tâches récurrentes, transmises à la fenêtre principale
    // (aussi en test, via /test/run-recurrences)
    onOccurrencesCreated(listeners.occurrencesCreated)
    return true
  },

  info: () => ({
    edition: 'local',
    url: getApiUrl(),
    authorization: apiHeaders().authorization,
    extraHeaders: {},
    capabilities: EDITION_CAPABILITIES.local,
    status: 'connected',
  }),

  // Jeton seul : pas de langue, core suit celle de l'interface
  headers: apiHeaders,

  // Maintenance quotidienne (sauvegarde, purge des archives), au démarrage puis chaque jour
  startBackground: startMaintenanceScheduler,
  stopBackground: stopMaintenanceScheduler,

  // Occurrences échues générées avant les rappels : elles sont rappelées dans le même passage
  async beforeReminders() {
    try {
      await runRecurrenceGeneration()
    } catch (err) {
      Logger.error('[scheduler] Échec de la génération des tâches récurrentes :', err)
    }
  },

  claimReminders: (now) => claimDueReminders(now),
  snoozeReminders,

  registerIpc() {
    // Emplacement de la base (cf. system/databaseLocation) : lu par les Paramètres,
    // puis changé après une boîte de dialogue native. Un nouvel emplacement
    // enregistré fait redémarrer l'app.
    ipcMain.handle('database:location', () => getDatabaseLocation())
    ipcMain.handle('database:move', (event) => moveDatabase(BrowserWindow.fromWebContents(event.sender)))
    ipcMain.handle('database:open', (event) => openDatabase(BrowserWindow.fromWebContents(event.sender)))
    ipcMain.handle('database:useDefault', (event) => useDefaultDatabase(BrowserWindow.fromWebContents(event.sender)))
  },

  mcp: localMcp,

  testHooks: {
    databaseLocation: getDatabaseLocationForTest,
    reset: resetDatabaseLocationForTest,
  },
}

export default localBackend
