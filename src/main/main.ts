import { app, BrowserWindow, ipcMain, screen, session, type WebPreferences } from 'electron'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  onNotificationClicked,
  setupNotificationActions,
  startNotificationScheduler,
  stopNotificationScheduler,
} from './scheduler/notificationScheduler.js'
import { setupSystemIntegration, shouldHideOnClose, wasLaunchedHidden } from './system/systemIntegration.js'
import { getRestorableWindowState, trackWindowState } from './system/windowState.js'
import { isWindowIdle } from './system/windowRelease.js'
import {
  afterAllWindowsClosed,
  createWindowRelease,
  launchWindowMode,
  routeFromUrl,
} from './system/windowRelease.helper.js'
import { trackInterfaceScale } from './system/interfaceScale.js'
import { exportDataToFile, importDataFromFile } from './system/dataTransfer.js'
import { isFolderKind, openFolder } from './system/folders.js'
import {
  clearOpenedDocumentCopies,
  documentIdFrom,
  openDocument,
  saveDocumentAs,
  setupOpenedDocumentCleanup,
} from './system/documents.js'
import { applyHardwareAcceleration, wasHardwareAccelerationEnabledAtLaunch } from './system/hardwareAcceleration.js'
import { scheduleRelaunch } from './system/relaunch.js'
import { isAboutLinkKind, openAboutLink } from './system/about.js'
import { openQuickAdd, setupQuickAdd } from './system/quickAdd.js'
import { setupMcp, stopMcp } from './system/mcp.js'
import { createDataChangedNotifier } from './system/dataChanged.js'
import { setupExternalLinks } from './system/externalLinks.js'
import { checkForUpdates, getUpdateStatus, installUpdate, setupUpdater } from './system/updater.js'
import { isSettingsKey, resetSettings, settingsStore } from './stores/settings.js'
import { getLocale, setupI18n } from './i18n.js'
import type { AppSettings } from '../core/shared/settings.constants.js'
import {
  APP_ID,
  APP_VERSION,
  DEV_RENDERER_URL,
  IS_DEV,
  IS_TEST,
  TEST_SESSION_PATH,
  TEST_INDEX,
  TEST_SLOTS,
  staticAsset,
} from './constants.js'
import Logger from 'electron-log'
import { setLocaleProvider } from '../core/i18n.js'
import { installTestBridge } from './system/testBridge.js'
import { TEST_WORKER_PID_ARG } from '../core/shared/test.constants.js'
import { EDITION } from './edition.js'
import { backend, setBackend, type Backend } from './backend/backend.js'

// Textes de core (colonnes par défaut, copies de modèles, motifs d'import) dans
// la langue de l'interface : catalogues sans base, embarqués par les deux éditions
setLocaleProvider(getLocale)

// Accélération matérielle selon le paramètre : Electron n'accepte de la couper
// qu'avant `ready`, donc au chargement du module et avant l'import du backend
applyHardwareAcceleration()

// Accès aux données de l'édition, chargé à la demande : seule l'édition locale
// charge l'API et la base (backend/local.ts), absentes du build de NexTask Client
const { default: editionBackend } = (await (EDITION === 'client'
  ? import('./backend/remote.js')
  : import('./backend/local.js'))) as { default: Backend }
setBackend(editionBackend)
Logger.info(`[édition] ${EDITION}`)

// Pont de test du main, appelé par les tests via electronApp.evaluate()
if (IS_TEST) {
  app.setPath('sessionData', TEST_SESSION_PATH)
  installTestBridge(editionBackend.testHooks)
}

// Vrai une fois le backend prêt (base et API locales, ou connexion vérifiée)
let backendReady = false

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

// Icône de la fenêtre et de la barre des tâches. L'exécutable packagé porte
// déjà la sienne, mais la fenêtre garde celle d'Electron sans ce réglage.
const WINDOW_ICON = staticAsset(process.platform === 'win32' ? 'icon.ico' : 'icon-256.png')

// Référence à la fenêtre principale
let mainWindow: BrowserWindow | null = null

// Écritures d'un assistant IA ou d'un autre client du serveur : la fenêtre relit ses données
const notifyDataChanged = createDataChangedNotifier(() => mainWindow)

// Page affichée par la fenêtre quand elle a été libérée, reprise à sa réouverture
let releasedRoute: string | null = null

// Fenêtre demandée avant la fin du démarrage (app lancée une seconde fois)
let windowRequested = false

// Tâche d'une notification cliquée, gardée tant que la page n'écoute pas
// encore `tasks:open` : le renderer la demande à son montage
let pendingTaskId: number | null = null
let rendererListening = false

// Tâches de fond arrêtées avec la dernière fenêtre (macOS)
let schedulersStopped = false

// Décalage entre les fenêtres des instances de test lancées en parallèle
const TEST_WINDOW_OFFSET = 24

// Fenêtre d'une instance de test sur le runner de la CI : écran 1024x768 moins
// la barre des tâches (1024x728), moins la cascade de ses 2 workers
const CI_TEST_WINDOW = { width: 1000, height: 704 }

/**
 * Fenêtre d'une instance de test : presque tout l'écran, décalée en cascade selon
 * l'index du worker. Maximisées, les fenêtres des workers se recouvraient
 * entièrement, et Windows bridait les processus des fenêtres cachées en les
 * confinant sur les cœurs basse consommation : les tests en parallèle n'allaient
 * guère plus vite qu'un seul worker. Un bord visible suffit à l'éviter.
 *
 * La marge dépend du nombre réel de workers : sur le petit écran de la CI
 * (1024x768, 2 workers), une marge prévue pour 8 réduisait trop la hauteur des
 * colonnes, qui défilaient au milieu des glisser-déposer.
 *
 * La fenêtre ne dépasse jamais celle de la CI : sur un grand écran, les tests
 * voient la même interface qu'en CI (dialogue de tâche qui défile, colonnes
 * basses), et un échec propre au petit écran se reproduit en local.
 */
function applyTestBounds(win: BrowserWindow) {
  const area = screen.getPrimaryDisplay().workArea
  const shift = (TEST_INDEX % TEST_SLOTS) * TEST_WINDOW_OFFSET
  const margin = (TEST_SLOTS - 1) * TEST_WINDOW_OFFSET
  win.setBounds({
    x: area.x + shift,
    y: area.y + shift,
    width: Math.min(area.width - margin, CI_TEST_WINDOW.width),
    height: Math.min(area.height - margin, CI_TEST_WINDOW.height),
  })
  win.show()
}

/**
 * Préférences web communes aux fenêtres de l'app (principale, ajout rapide).
 */
function rendererWebPreferences(): WebPreferences {
  return {
    preload: join(__dirname, 'preload.js'),
    nodeIntegration: false,
    contextIsolation: true,
  }
}

/**
 * Charge le renderer dans une fenêtre : serveur Vite en dev, serveur statique
 * des tests en test, fichier construit en prod.
 *
 * @param win Fenêtre à charger
 * @param route Route du renderer (historique en hash), la page d'accueil par défaut
 */
function loadRenderer(win: BrowserWindow, route = '/') {
  const loading = DEV_RENDERER_URL
    ? win.loadURL(`${DEV_RENDERER_URL}#${route}`)
    : win.loadFile(join(app.getAppPath(), 'renderer', 'index.html'), { hash: route })
  loading.catch((err) => Logger.error(`Erreur au chargement du renderer (${route}) :`, err))
}

/**
 * Crée la fenêtre principale, sur la page où elle a été libérée le cas échéant.
 *
 * @param minimized Lancement « réduit » sans icône dans la zone de notification :
 *   la fenêtre part dans la barre des tâches
 */
function createWindow(minimized = false) {
  const reopenedRoute = releasedRoute
  releasedRoute = null

  // Dernière taille et position, si le paramètre le demande et qu'elles tombent sur un écran
  const restored = getRestorableWindowState(reopenedRoute !== null)

  const win = new BrowserWindow({
    width: restored?.width ?? 800,
    height: restored?.height ?? 600,
    x: restored?.x,
    y: restored?.y,
    icon: WINDOW_ICON,
    autoHideMenuBar: true,
    frame: true,
    webPreferences: rendererWebPreferences(),
    show: !IS_TEST && !minimized,
  })
  mainWindow = win

  // Plein écran fenêtré, sauf dernière taille non maximisée à restaurer (déjà
  // appliquée à la création), ou cascade des instances en test
  const applyStartupSize = () => {
    if (IS_TEST) applyTestBounds(win)
    else if (!restored || restored.maximized) win.maximize()
    // Reposée après la création, qui arrondit la taille sur un écran à 125 ou
    // 150 % : la fenêtre grandirait un peu à chaque réouverture
    else win.setBounds({ x: restored.x, y: restored.y, width: restored.width, height: restored.height })
  }

  if (minimized) {
    win.minimize()
    win.once('restore', applyStartupSize)
  } else {
    applyStartupSize()
  }

  // Taille et position enregistrées pour le prochain démarrage
  trackWindowState(win)

  // Taille de l'interface, suivie au fil des changements du paramètre
  trackInterfaceScale(win)

  // Fermeture avec « garder en arrière-plan » : la fenêtre est masquée tout de
  // suite, puis libérée si elle n'est pas rouverte. Libérée, elle n'est déjà
  // plus la fenêtre principale et se ferme vraiment.
  win.on('close', (event) => {
    if (mainWindow !== win || !shouldHideOnClose()) return
    event.preventDefault()
    win.hide()
    windowRelease.schedule()
  })
  win.on('show', () => windowRelease.cancel())

  // Page rechargée : elle n'écoute de nouveau qu'une fois montée
  win.webContents.on('did-start-navigation', (details) => {
    if (mainWindow === win && details.isMainFrame && !details.isSameDocument) rendererListening = false
  })

  loadRenderer(win, reopenedRoute ?? '/')

  win.on('closed', () => {
    if (mainWindow === win) forgetMainWindow()
  })
}

/** Oublie la fenêtre principale, fermée ou sur le point de l'être. */
function forgetMainWindow() {
  windowRelease.cancel()
  mainWindow = null
  rendererListening = false
}

// Libération de la fenêtre masquée dans la zone de notification
const windowRelease = createWindowRelease({
  isReleasable: () => mainWindow !== null && !mainWindow.isVisible() && shouldHideOnClose(),
  isIdle: async () => mainWindow !== null && isWindowIdle(mainWindow),
  release: () => {
    const win = mainWindow
    if (!win) return
    releasedRoute = routeFromUrl(win.webContents.getURL())
    // Oubliée avant sa fermeture : une demande d'ouverture arrivée entre-temps
    // en crée une nouvelle. `close` plutôt que `destroy`, pour que la page
    // reçoive `beforeunload` (envoi des dernières modifications).
    forgetMainWindow()
    win.close()
    Logger.info('[window] Fenêtre masquée libérée')
  },
})

/**
 * Ramène la fenêtre principale au premier plan (seconde instance, icône de la
 * zone de notification), en la recréant si elle a été fermée.
 */
function showMainWindow() {
  // Backend pas encore prêt : la fenêtre sera créée juste après (elle en a besoin)
  if (!app.isReady() || !backendReady) {
    windowRequested = true
    return
  }
  if (!mainWindow) {
    createWindow()
    return
  }
  if (mainWindow.isMinimized()) mainWindow.restore()
  if (!mainWindow.isVisible()) mainWindow.show()
  mainWindow.focus()
}

/**
 * Clic sur une notification de rappel : la fenêtre principale revient au
 * premier plan et, si la notification n'annonçait qu'une tâche, l'ouvre en
 * édition. Plusieurs tâches : le tableau seul, qui les montre toutes.
 *
 * @param taskIds Ids des tâches annoncées par la notification
 */
function openNotifiedTasks(taskIds: number[]) {
  // En test, la fenêtre reste masquée comme au lancement
  if (!IS_TEST) showMainWindow()
  if (taskIds.length !== 1 || !mainWindow) return

  // Fenêtre recréée à l'instant : la page demandera la tâche une fois montée
  if (rendererListening) mainWindow.webContents.send('tasks:open', taskIds[0])
  else pendingTaskId = taskIds[0]
}

/**
 * Icône de la zone de notification retirée : une fenêtre masquée ou libérée
 * revient, sinon l'app continuerait sans rien pour la rouvrir ni la quitter.
 */
function showWindowWithoutTray() {
  if (!mainWindow?.isVisible()) showMainWindow()
}

/**
 * Démarre les tâches de fond. Désactivées en mode test : les tests les
 * déclenchent par le pont de test (runNotifications) et /test/run-*, pour un
 * comportement déterministe.
 */
function startSchedulers() {
  if (IS_TEST) return

  // Notifications (tâches dont la startDate est dépassée), précédées à chaque
  // tick de la génération des tâches récurrentes
  startNotificationScheduler()

  // Tâches de fond du backend (sauvegarde et purge des archives en local), au
  // démarrage puis chaque jour
  backend().startBackground()
}

/**
 * En test, arrête l'app quand le worker Playwright qui l'a lancée disparaît. Un
 * worker qui plante laisserait sinon une instance orpheline, qui garderait son
 * port et sa base et ferait échouer toutes les instances relancées après elle.
 */
function quitWithTestWorker() {
  const arg = process.argv.find((a) => a.startsWith(TEST_WORKER_PID_ARG))
  if (!arg) return
  const workerPid = Number(arg.slice(TEST_WORKER_PID_ARG.length))

  setInterval(() => {
    try {
      // Signal 0 : vérifie seulement que le processus existe
      process.kill(workerPid, 0)
    } catch {
      Logger.warn(`Worker de test ${workerPid} disparu, arrêt de l'instance`)
      app.exit(0)
    }
  }, 1000).unref()
}

// Verrou d'instance unique
const gotTheLock = IS_TEST || app.requestSingleInstanceLock()

if (gotTheLock) {
  // Déclenché dans l'instance déjà en cours quand une seconde est lancée.
  app.on('second-instance', showMainWindow)
} else {
  // Une instance tourne déjà ? On quitte, le processus existant sera notifié
  // via `second-instance` et ramènera sa fenêtre au premier plan.
  app.quit()
}

// Pont IPC d'electron-log : les journaux du renderer (electron-log/renderer)
// rejoignent ceux du main. Son preload, ajouté aux sessions, n'importe
// qu'electron et passe donc dans le renderer sandboxé.
Logger.initialize()

/**
 * Démarrage de l'application, une fois Electron prêt.
 */
async function onReady() {
  // Windows rattache l'icône de la barre des tâches et les notifications à cet
  // identifiant. Sans lui, l'app s'affiche sous l'identité d'Electron.
  //
  // Dissociation prod et dev au niveau de l'id de l'app
  app.setAppUserModelId(IS_DEV ? `${APP_ID}.dev` : APP_ID)

  // Langue de l'interface, avant les seeds (colonnes et tags initiaux traduits)
  // et les fenêtres
  setupI18n()

  // Base et API locales, ou connexion au serveur. Les occurrences des tâches
  // récurrentes générées en local sont transmises à la fenêtre principale, qui
  // les ajoute au tableau sans recharger (aussi en test, via /test/run-recurrences).
  // Envoyées en JSON (décodé par le preload) pour arriver dans la même forme
  // que les réponses de l'API : dates en chaînes ISO, pas en objets Date.
  const started = await backend().start({
    occurrencesCreated: (tasks) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('tasks:created', JSON.stringify(tasks))
      }
    },
    dataChanged: notifyDataChanged,
  })
  if (!started) {
    app.quit()
    return
  }
  backendReady = true

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': ["script-src 'self'"],
      },
    })
  })

  // Liens cliqués dans les pages : navigateur par défaut, jamais dans l'app
  setupExternalLinks()

  // Copies des documents ouverts : celles restées du lancement précédent, sans
  // attendre (rien n'en dépend), puis celles de ce lancement à la fermeture
  void clearOpenedDocumentCopies()
  setupOpenedDocumentCleanup()

  // Icône de la zone de notification et lancement au démarrage, avant la
  // fenêtre qui en dépend pour un lancement réduit
  setupSystemIntegration(showMainWindow, openQuickAdd, showWindowWithoutTray)

  // Raccourci global d'ajout rapide et pont avec la fenêtre principale
  setupQuickAdd({
    webPreferences: rendererWebPreferences,
    loadRoute: loadRenderer,
    getMainWindow: () => mainWindow,
  })

  // Accès MCP des assistants IA, dans l'édition locale et selon le paramètre :
  // écritures signalées à la fenêtre principale, qui relit ses données
  const mcpHost = backend().mcp
  if (mcpHost) {
    setupMcp(mcpHost, notifyDataChanged)
    app.on('will-quit', () => void stopMcp())
  }

  // Clic sur une notification de rappel
  onNotificationClicked(openNotifiedTasks)

  // Boutons de report des rappels, la base étant prête
  setupNotificationActions()

  // Lancement « réduit » à l'ouverture de session : pas de fenêtre avant qu'on la demande
  const launchMode = launchWindowMode(wasLaunchedHidden(), shouldHideOnClose(), windowRequested)
  if (launchMode !== 'none') createWindow(launchMode === 'minimized')

  startSchedulers()

  if (IS_TEST) quitWithTestWorker()

  // Mise à jour depuis les releases GitHub, seulement pour l'app packagée
  setupUpdater()

  // Clic sur l'icône du Dock (macOS) sans fenêtre principale. Le backend est
  // resté prêt, et les tâches de fond ne repartent que si elles l'ont été.
  app.on('activate', () => {
    if (mainWindow) return
    createWindow()
    if (schedulersStopped) startSchedulers()
    schedulersStopped = false
  })
}

app
  .whenReady()
  .then(onReady)
  .catch((err) => Logger.error("Erreur au démarrage de l'application :", err))

app.on('window-all-closed', () => {
  // Fenêtre libérée dans la zone de notification (ou ajout rapide refermé
  // ensuite) : rappels et récurrences continuent
  const next = afterAllWindowsClosed(shouldHideOnClose(), process.platform)
  if (next === 'keep') return

  stopNotificationScheduler()
  backend().stopBackground()
  schedulersStopped = true
  if (next === 'quit') app.quit()
})

// Tâche d'une notification cliquée avant le montage de la page, qui écoute
// désormais `tasks:open`
ipcMain.handle('tasks:takePending', (event): number | null => {
  if (event.sender !== mainWindow?.webContents) return null
  rendererListening = true
  const taskId = pendingTaskId
  pendingTaskId = null
  return taskId
})

ipcMain.on('message', (event, message) => {
  Logger.debug(message)
})

// Console du navigateur, ouverte par le bouton de l'en-tête : toujours en dev,
// en prod seulement si le paramètre affiche le bouton
ipcMain.on('devtools:toggle', (event) => {
  if (!DEV_RENDERER_URL && !settingsStore.get('showDevToolsButton')) return
  event.sender.toggleDevTools()
})

// Pont des paramètres : lecture groupée en un seul aller-retour au démarrage
ipcMain.handle('settings:getAll', () => {
  const values = settingsStore.store
  Logger.debug('Lecture des paramètres :', values)
  return values
})

// Écriture d'un paramètre : clé limitée à la liste connue, valeur validée par
// le schéma d'electron-store (qui lève une erreur, renvoyée au renderer)
ipcMain.handle('settings:set', (_, key: unknown, value: unknown) => {
  if (!isSettingsKey(key)) {
    Logger.warn(`Paramètre inconnu refusé : ${String(key)}`)
    throw new Error(`Paramètre inconnu : ${String(key)}`)
  }

  Logger.debug(`Écriture du paramètre : ${key} = ${value}`)
  settingsStore.set(key, value as AppSettings[typeof key])
})

// Remise des paramètres à leurs valeurs par défaut (confirmée côté renderer),
// qui reçoit en retour les valeurs à appliquer
ipcMain.handle('settings:reset', () => {
  Logger.info('Paramètres remis à leurs valeurs par défaut')
  return resetSettings()
})

// Export des données : boîte de dialogue d'enregistrement, données lues via
// GET /data/export. Une erreur est renvoyée au renderer.
ipcMain.handle('data:export', (event) => exportDataToFile(BrowserWindow.fromWebContents(event.sender)))

// Import des données (confirmé côté renderer) : boîte de dialogue d'ouverture,
// données remplacées via POST /data/import
ipcMain.handle('data:import', (event) => importDataFromFile(BrowserWindow.fromWebContents(event.sender)))

// Ouverture du dossier des données ou des journaux dans l'explorateur de
// fichiers. Dossier limité à la liste connue, échec renvoyé au renderer.
ipcMain.handle('folders:open', (_, kind: unknown) => {
  if (!isFolderKind(kind)) {
    Logger.warn(`Dossier inconnu refusé : ${String(kind)}`)
    throw new Error(`Dossier inconnu : ${String(kind)}`)
  }

  return openFolder(kind)
})

// Documents joints aux tâches (cf. system/documents) : ouverture dans
// l'application par défaut, ou enregistrement après une boîte de dialogue
// native. Contenu lu via GET /documents/:id/content, échec renvoyé au renderer.
ipcMain.handle('documents:open', (_, id: unknown) => openDocument(documentIdFrom(id)))
ipcMain.handle('documents:saveAs', (event, id: unknown, name: unknown) =>
  saveDocumentAs(BrowserWindow.fromWebContents(event.sender), documentIdFrom(id), String(name)),
)

// Connexion à l'API, lue par le preload à l'ouverture de chaque fenêtre (appel
// synchrone : le renderer en a besoin avant ses premières requêtes)
ipcMain.on('server:info', (event) => {
  event.returnValue = backend().info()
})

// IPC propres à l'édition : emplacement de la base (local), connexion au
// serveur (client). Une connexion changée recharge toutes les fenêtres
backend().registerIpc(() => {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.reload()
  }
})

// Accélération matérielle du lancement en cours, comparée au paramètre par la
// page Paramètres, et redémarrage demandé pour l'appliquer
ipcMain.handle('app:launchHardwareAcceleration', () => wasHardwareAccelerationEnabledAtLaunch())
ipcMain.handle('app:relaunch', () => scheduleRelaunch())

// Version de l'app, affichée dans la section « À propos » des Paramètres
ipcMain.handle('about:version', () => APP_VERSION)

// Ouverture d'un lien de la section « À propos » dans le navigateur par
// défaut. Lien limité à la liste connue, échec renvoyé au renderer.
ipcMain.handle('about:open', (_, kind: unknown) => {
  if (!isAboutLinkKind(kind)) {
    Logger.warn(`Lien inconnu refusé : ${String(kind)}`)
    throw new Error(`Lien inconnu : ${String(kind)}`)
  }

  return openAboutLink(kind)
})

// Mise à jour automatique (cf. system/updater) : état lu au chargement du
// renderer, puis suivi via `update:status`
ipcMain.handle('update:status', () => getUpdateStatus())

// Recherche d'une nouvelle version, demandée depuis les Paramètres
ipcMain.handle('update:check', () => checkForUpdates())

// Redémarrage pour installer la version téléchargée
ipcMain.handle('update:install', () => installUpdate())
