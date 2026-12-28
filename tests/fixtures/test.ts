import { test as base, expect, type APIRequestContext, Page } from '@playwright/test'
import { _electron as electron, ElectronApplication } from 'playwright'
import { Header } from '../components/Header'
import { TaskBoard } from '../components/TaskBoard'
import { TagPicker } from '../components/TagPicker'
import { TagFilter } from '../components/TagFilter'
import { SettingsPage } from '../components/SettingsPage'
import { ArchivesPage } from '../components/ArchivesPage'
import { ChecklistsPage } from '../components/ChecklistsPage'
import { NotesPage } from '../components/NotesPage'
import { TaskChecklist } from '../components/TaskChecklist'
import { TaskDocuments } from '../components/TaskDocuments'
import { UndoToast } from '../components/UndoToast'
import { RecurrenceFields } from '../components/RecurrenceFields'
import { BoardSwitcher } from '../components/BoardSwitcher'
import { PlanningPage } from '../components/PlanningPage'
import { electronArgs } from '../../scripts/server-utils.ts'
import { API, API_HEADERS, API_TOKEN, IS_REMOTE, REMOTE_TOKEN, TEST_INDEX } from '../helpers/api.helper'
import { resetApp } from '../helpers/desktop.helper'
import { startRemoteServer, stopRemoteServer } from '../helpers/remote.helper'
import { TEST_RENDERER_PORT } from '../helpers/renderer.helper'
import {
  TEST_INDEX_ARG,
  TEST_SERVER_TOKEN_ARG,
  TEST_SERVER_URL_ARG,
  TEST_SLOTS_ARG,
  TEST_WORKER_PID_ARG,
} from '@core/shared/test.constants'
import { API_TOKEN_ENV } from '@core/shared/api.constants'

type Fixtures = {
  ui: boolean
  cleanState: void
  page: Page
  header: Header
  taskBoard: TaskBoard
  tagPicker: TagPicker
  tagFilter: TagFilter
  settingsPage: SettingsPage
  archivesPage: ArchivesPage
  checklistsPage: ChecklistsPage
  notesPage: NotesPage
  taskChecklist: TaskChecklist
  taskDocuments: TaskDocuments
  undoToast: UndoToast
  recurrenceFields: RecurrenceFields
  boardSwitcher: BoardSwitcher
  planningPage: PlanningPage
}

type WorkerFixtures = {
  apiRequest: APIRequestContext
  electronApp: ElectronApplication
}

/**
 * Remplace `page.request` d'une fenêtre par le client authentifié du worker.
 *
 * Les appels directs des tests passent par `page.request`, sans jeton. Poser le
 * jeton sur tout le contexte (`extraHTTPHeaders`) l'ajouterait aussi aux
 * requêtes du renderer, et masquerait un renderer qui ne l'envoie plus.
 *
 * @param page Fenêtre de l'app
 * @param request Client de l'API, jeton compris
 */
function authorizeApiCalls(page: Page, request: APIRequestContext): void {
  Object.defineProperty(page, 'request', { value: request, configurable: true })
}

/**
 * Base du lancement d'un test
 */
export const test = base.extend<Fixtures, WorkerFixtures>({
  /**
   * Le test passe par l'interface : `cleanState` recharge alors la page après le reset.
   * Les tests d'API pure le désactivent avec `test.use({ ui: false })` et
   * s'épargnent ce rechargement, la plus grande part de leur durée.
   */
  ui: [true, { option: true }],

  /**
   * Client de l'API pour les appels directs des tests : jeton du worker,
   * imposé à son app (cf. API_TOKEN_ENV).
   */
  apiRequest: [
    async ({ playwright }, use) => {
      const request = await playwright.request.newContext({ extraHTTPHeaders: API_HEADERS })
      try {
        await use(request)
      } finally {
        await request.dispose()
      }
    },
    { scope: 'worker' },
  ],

  /** Fixture `request` de Playwright, jeton compris. */
  request: async ({ apiRequest }, use) => {
    await use(apiRequest)
  },

  electronApp: [
    async ({ apiRequest }, use, workerInfo) => {
      // Mode remote : serveur du worker démarré avant l'app (NexTask Client), qui
      // s'y connecte par arguments, sans écran de connexion
      if (IS_REMOTE) await startRemoteServer()
      const serverArgs = IS_REMOTE ? [`${TEST_SERVER_URL_ARG}${API}`, `${TEST_SERVER_TOKEN_ARG}${REMOTE_TOKEN}`] : []

      const app = await electron.launch({
        // Instance propre au worker : base, paramètres et port à part (cf. test.constants.ts).
        // Renderer construit, servi par le serveur commun à tous les workers (cf. playwright.config.ts).
        // Le nombre de workers dimensionne sa fenêtre, en cascade avec les autres (cf. main.ts).
        // Le PID du worker permet à l'app de s'arrêter si le worker plante (cf. main.ts).
        args: electronArgs(TEST_RENDERER_PORT, [
          '--test',
          `${TEST_INDEX_ARG}${TEST_INDEX}`,
          `${TEST_SLOTS_ARG}${workerInfo.config.workers}`,
          `${TEST_WORKER_PID_ARG}${process.pid}`,
          ...serverArgs,
        ]),
        // Mode dev explicite (renderer chargé depuis un serveur, base dans le projet) :
        // rien ne le pose dans l'environnement hérité du worker
        // Jeton de l'API imposé, connu des appels directs des tests (cf. apiRequest)
        env: { ...process.env, NODE_ENV: 'development', [API_TOKEN_ENV]: API_TOKEN } as Record<string, string>,
      })

      // Appels directs authentifiés, pour toutes les fenêtres (ajout rapide,
      // fenêtre principale recréée…)
      for (const window of app.windows()) authorizeApiCalls(window, apiRequest)
      app.on('window', (window) => authorizeApiCalls(window, apiRequest))

      try {
        await use(app)
      } finally {
        await app.close()
        if (IS_REMOTE) stopRemoteServer()
      }
    },
    { scope: 'worker', auto: true, timeout: 100000 },
  ],

  page: async ({ electronApp }, use) => {
    const page = await electronApp.firstWindow()

    // Animations réduites : SortableJS n'anime pas les cartes pendant un drag,
    // les gestes Playwright visent donc des positions stables. Pris en compte au
    // rechargement fait par `cleanState` avant chaque test.
    await page.emulateMedia({ reducedMotion: 'reduce' })

    await use(page)
  },

  header: async ({ page }, use) => {
    await use(new Header(page))
  },

  taskBoard: async ({ page }, use) => {
    await use(new TaskBoard(page))
  },

  tagPicker: async ({ page }, use) => {
    await use(new TagPicker(page))
  },

  tagFilter: async ({ page }, use) => {
    await use(new TagFilter(page))
  },

  settingsPage: async ({ page }, use) => {
    await use(new SettingsPage(page))
  },

  archivesPage: async ({ page }, use) => {
    await use(new ArchivesPage(page))
  },

  checklistsPage: async ({ page }, use) => {
    await use(new ChecklistsPage(page))
  },

  notesPage: async ({ page }, use) => {
    await use(new NotesPage(page))
  },

  taskChecklist: async ({ page }, use) => {
    await use(new TaskChecklist(page))
  },

  taskDocuments: async ({ page }, use) => {
    await use(new TaskDocuments(page))
  },

  undoToast: async ({ page }, use) => {
    await use(new UndoToast(page))
  },

  recurrenceFields: async ({ page }, use) => {
    await use(new RecurrenceFields(page))
  },

  boardSwitcher: async ({ page }, use) => {
    await use(new BoardSwitcher(page))
  },

  planningPage: async ({ page }, use) => {
    await use(new PlanningPage(page))
  },

  /**
   * Isolation : remet le main (paramètres, ouvertures notées…) et la base de test
   * à zéro avant chaque test (pont de test puis POST /test/reset, cf. resetApp),
   * puis recharge la page (sauf `ui: false`). Petite boucle de retry pour couvrir
   * le tout premier test (le serveur Fastify peut finir de démarrer).
   *
   * Fixture automatique plutôt qu'un test.beforeEach dans ce module : ce module
   * n'est évalué qu'une fois par worker, un hook déclaré ici ne s'appliquerait
   * qu'au premier fichier de tests chargé.
   */
  cleanState: [
    async ({ electronApp, page, ui }, use) => {
      // Garantit que l'app (et donc son serveur) est démarrée
      await page.waitForLoadState('domcontentloaded')

      // 1) Reset de la base (avec retry pour couvrir le tout premier test)
      let lastError: unknown
      let done = false
      for (let attempt = 0; attempt < 20 && !done; attempt++) {
        try {
          await resetApp(electronApp, page.request)
          done = true
          break
        } catch (err) {
          lastError = err
        }
        await new Promise((r) => setTimeout(r, 250))
      }
      if (!done) throw new Error(`Impossible de réinitialiser la base de test : ${lastError}`)

      // Test d'API pure : la page n'est pas lue, inutile de la recharger
      if (!ui) {
        await use()
        return
      }

      // 2) Retour au tableau (un test précédent a pu finir sur une autre page),
      // rechargement pour purger le cache Pinia, puis attente du tableau chargé
      await page.evaluate(() => {
        window.location.hash = '#/'
      })
      await page.reload()
      await page.waitForLoadState('domcontentloaded')
      await expect(page.getByTestId('stage-column').first()).toBeVisible()

      await use()
    },
    { auto: true },
  ],
})

export { expect } from '@playwright/test'
