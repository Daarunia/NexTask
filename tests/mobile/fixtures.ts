import { type APIRequestContext, expect, type Page, test as base } from '@playwright/test'
import { CLIENT_ID_HEADER } from '../../src/core/shared/api.constants'

/** Serveurs lancés par playwright.mobile.config.ts : un par worker, chacun avec sa base. */
export const MOBILE_WORKERS = 2
const FIRST_API_PORT = 3490

/** Port du serveur d'un worker. */
export function mobileApiPort(worker: number): number {
  return FIRST_API_PORT + worker
}

/** Adresse du serveur d'un worker, celui en cours par défaut. */
export function mobileApi(worker = Number(process.env.TEST_PARALLEL_INDEX ?? 0)): string {
  return `http://localhost:${mobileApiPort(worker)}`
}

/** App compilée, commune aux workers. */
export const MOBILE_APP_PORT = 8091
export const MOBILE_APP = `http://localhost:${MOBILE_APP_PORT}`
export const MOBILE_TOKEN = 'mobile-test-token-'.padEnd(40, 'x')

// En mode test, le serveur n'annonce que les écritures d'un client identifié
const headers = { authorization: `Bearer ${MOBILE_TOKEN}`, [CLIENT_ID_HEADER]: 'mobile-tests' }

/** Appels directs au serveur, comme un autre client. */
export class ServerApi {
  constructor(private readonly request: APIRequestContext) {}

  /** Appel JSON, en échec si le serveur refuse. */
  async call<T = any>(method: string, path: string, data?: unknown): Promise<T> {
    const response = await this.request.fetch(`${mobileApi()}${path}`, { method, headers, data })
    expect(response.ok(), `${method} ${path} : ${response.status()} ${await response.text()}`).toBe(true)
    return response.status() === 204 ? (undefined as T) : response.json()
  }

  /** Colonnes du premier tableau. */
  stages(): Promise<{ id: number; name: string; boardId: number }[]> {
    return this.call('GET', '/stages')
  }

  /** Crée une tâche, dans la première colonne par défaut. */
  async createTask(title: string, fields: Record<string, unknown> = {}): Promise<{ id: number }> {
    const [stage] = await this.stages()
    return this.call('POST', '/tasks', { title, version: '1.0', position: 0, stageId: stage.id, ...fields })
  }
}

/** Écrans de l'app, au toucher. */
export class MobileApp {
  constructor(readonly page: Page) {}

  /** Ouvre l'app déjà connectée, comme au deuxième lancement. */
  async open(): Promise<void> {
    await this.page.addInitScript(
      ([url, token]) => {
        // Une seule fois : un rechargement après une déconnexion ne doit pas rendre le jeton
        if (localStorage.getItem('CapacitorStorage.server.url')) return
        localStorage.setItem('CapacitorStorage.server.url', url)
        localStorage.setItem('capacitor-storage_server.token', JSON.stringify(token))
      },
      [mobileApi(), MOBILE_TOKEN],
    )
    await this.page.goto('/')
    await expect(this.page.getByTestId('bottom-nav')).toBeVisible()
  }

  /** Carte d'une tâche affichée. */
  card(title: string) {
    return this.page.getByTestId('task-card').filter({ hasText: title })
  }

  /** Va à un écran par la navigation du bas. */
  async goTo(screen: 'home' | 'planning' | 'notes' | 'checklists' | 'settings'): Promise<void> {
    await this.page.getByTestId(`nav-${screen}`).tap()
  }

  /** Appui long sur une carte, qu'Android envoie comme un clic droit. */
  async longPress(title: string): Promise<void> {
    await this.card(title).dispatchEvent('contextmenu')
    await expect(this.page.getByTestId('task-actions')).toBeVisible()
  }
}

/** Test sur une base remise à zéro, sans erreur de page tolérée. */
export const test = base.extend<{ api: ServerApi; app: MobileApp }>({
  api: async ({ request }, use) => {
    const api = new ServerApi(request)
    await api.call('POST', '/test/reset')
    await use(api)
  },
  app: async ({ page, api: _api }, use) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await use(new MobileApp(page))
    expect(errors).toEqual([])
  },
})

export { expect }
