import path from 'node:path'
import { existsSync, readFileSync } from 'node:fs'
import { app } from 'electron'
import { API_TOKEN_ENV, DEV_API_PORT, testApiPort } from '../core/shared/api.constants.js'
import { TEST_INDEX_ARG, TEST_SLOTS_ARG, testFileSuffix } from '../core/shared/test.constants.js'
import { EDITION } from './edition.js'

// Identifiant applicatif Windows : conditionne le regroupement dans la barre
// des tâches et l'expéditeur des notifications. À garder aligné sur `appId`
// dans electron-builder.json et electron-builder.client.json : NexTask Client
// a le sien, les deux apps s'installent côte à côte
export const APP_ID = EDITION === 'client' ? 'com.daarunia.nextask.client' : 'com.daarunia.nextask'

// En dev ?
export const IS_DEV = process.env.NODE_ENV === 'development'
export const IS_TEST = process.argv.includes('--test')

// Index du worker Playwright qui a lancé l'app (`--test-index=N`, 0 par défaut) :
// les instances de test lancées en parallèle ont chacune leurs fichiers, leur
// port et leur place à l'écran, cf. test.constants.ts
const testIndexArg = process.argv.find((arg) => arg.startsWith(TEST_INDEX_ARG))
export const TEST_INDEX = testIndexArg ? Number(testIndexArg.slice(TEST_INDEX_ARG.length)) : 0
const TEST_SUFFIX = testFileSuffix(TEST_INDEX)

// Nombre d'instances de test lancées en parallèle (`--test-slots=N`, 1 par défaut) :
// leurs fenêtres se partagent l'écran en cascade, cf. main.ts
const testSlotsArg = process.argv.find((arg) => arg.startsWith(TEST_SLOTS_ARG))
export const TEST_SLOTS = testSlotsArg ? Math.max(1, Number(testSlotsArg.slice(TEST_SLOTS_ARG.length))) : 1

// Version de l'app.
export const APP_VERSION: string = app.isPackaged
  ? app.getVersion()
  : JSON.parse(readFileSync(path.join(process.cwd(), 'package.json'), 'utf8')).version

// Chemin de base pour dev / prod
export const CURRENT_PATH = IS_DEV ? process.cwd() : app.getPath('userData')

// Nom du fichier de base selon l'environnement (test.db isolée en mode test)
let DB_FILE = 'app.db'
if (IS_TEST) {
  DB_FILE = `test${TEST_SUFFIX}.db`
} else if (IS_DEV) {
  DB_FILE = 'dev.db'
}

// Dossier des données de l'app : base par défaut, sauvegardes (userData en
// prod, racine du projet en dev et en test)
export const DATA_PATH = CURRENT_PATH

// Emplacement par défaut de la base. L'emplacement réellement utilisé, que
// l'utilisateur peut changer, est donné par database/location.ts (DB_PATH)
export const DEFAULT_DB_PATH = path.join(DATA_PATH, DB_FILE)

// Sauvegardes automatiques de la base, dans un dossier à part en test pour ne
// jamais toucher à celles du dev (le reset de test le vide)
export const BACKUPS_PATH = path.join(DATA_PATH, IS_TEST ? `backups-test${TEST_SUFFIX}` : 'backups')

// Copies des documents ouverts depuis l'app, dans le dossier temporaire du
// système, à part pour chaque instance de test (cf. system/documents.ts)
export const OPENED_DOCUMENTS_PATH = path.join(
  app.getPath('temp'),
  IS_TEST ? `nextask-documents-test${TEST_SUFFIX}` : 'nextask-documents',
)

// Profil Chromium (cache, localStorage) d'une instance de test. Partagé, le cache
// verrouillé par une première instance retarde de plusieurs secondes le
// chargement des suivantes
export const TEST_SESSION_PATH = path.join(app.getPath('userData'), `session-test${TEST_SUFFIX}`)

// Nom du fichier de paramètres (electron-store, dans userData), isolé comme la
// base en test et en dev pour ne jamais toucher aux paramètres réels
let SETTINGS_NAME = 'config'
if (IS_TEST) {
  SETTINGS_NAME = `config.test${TEST_SUFFIX}`
} else if (IS_DEV) {
  SETTINGS_NAME = 'config.dev'
}
export const SETTINGS_FILE = SETTINGS_NAME

// Nom du fichier qui garde l'emplacement de la base (electron-store, dans
// userData), isolé comme les paramètres en test et en dev
let STORAGE_NAME = 'storage'
if (IS_TEST) {
  STORAGE_NAME = `storage.test${TEST_SUFFIX}`
} else if (IS_DEV) {
  STORAGE_NAME = 'storage.dev'
}
export const STORAGE_FILE = STORAGE_NAME

// Nom du fichier qui garde le serveur de NexTask Client et son jeton chiffré
// (electron-store, dans userData), isolé comme les paramètres en test et en dev
let CONNECTION_NAME = 'connection'
if (IS_TEST) {
  CONNECTION_NAME = `connection.test${TEST_SUFFIX}`
} else if (IS_DEV) {
  CONNECTION_NAME = 'connection.dev'
}
export const CONNECTION_FILE = CONNECTION_NAME

// Nom du fichier qui garde le jeton de l'accès MCP (electron-store, dans
// userData), à part des paramètres : leur remise à zéro ne change pas le jeton,
// et le pont générique des paramètres ne peut pas le lire. Isolé en test et en dev
let MCP_NAME = 'mcp'
if (IS_TEST) {
  MCP_NAME = `mcp.test${TEST_SUFFIX}`
} else if (IS_DEV) {
  MCP_NAME = 'mcp.dev'
}
export const MCP_FILE = MCP_NAME

// Port du serveur Fastify : fixe en test et en dev, libre (0, choisi par le
// système) en prod, cf. api.constants.ts
let SERVER_PORT = 0
if (IS_TEST) {
  SERVER_PORT = testApiPort(TEST_INDEX)
} else if (IS_DEV) {
  SERVER_PORT = DEV_API_PORT
}
export const API_PORT = SERVER_PORT

// Jeton de l'API imposé par les tests E2E (cf. API_TOKEN_ENV), qui l'envoient
// dans leurs appels directs. Jamais lu hors du mode test ni dans l'app packagée :
// l'app installée tire toujours un jeton neuf (cf. core/server/index.ts)
export const TEST_API_TOKEN = (IS_TEST && !app.isPackaged && process.env[API_TOKEN_ENV]) || undefined

// Renderer chargé depuis un serveur en dev (Vite) et en test (serveur statique des
// tests), sur le port passé par le script de lancement. Null en prod, le renderer
// étant chargé en file://.
export const DEV_RENDERER_URL = IS_DEV ? `http://localhost:${process.argv[2]}` : null

// Chemin vers les ressources (process.resourcesPath en prod, current en dev)
export const RESOURCES_PATH = IS_DEV ? CURRENT_PATH : process.resourcesPath

// Chemin vers les seeds
export const SEEDS_PATH = path.join(RESOURCES_PATH, IS_DEV ? 'src/core/prisma/seeds' : 'prisma/seeds')

// Chemin vers les migrations
export const MIGRATIONS_PATH = path.join(RESOURCES_PATH, IS_DEV ? 'src/core/prisma/migrations' : 'prisma/migrations')

// Emplacements possibles des assets statiques
const STATIC_DIRS = [path.join(process.cwd(), 'src', 'main', 'static'), path.join(RESOURCES_PATH, 'static')]

/** Premier dossier d'assets statiques présent, transmis à core (logo de Swagger). */
export const STATIC_DIR: string | undefined = STATIC_DIRS.find((directory) => existsSync(directory))

/**
 * Chemin absolu d'un asset statique, ou `undefined` s'il est introuvable.
 *
 * @param name Nom du fichier dans `src/main/static`
 */
export function staticAsset(name: string): string | undefined {
  return STATIC_DIRS.map((directory) => path.join(directory, name)).find((filePath) => existsSync(filePath))
}
