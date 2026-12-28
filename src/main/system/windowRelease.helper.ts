/**
 * Libération de la fenêtre principale masquée dans la zone de notification.
 *
 * Masquée, la fenêtre garde tout son renderer en mémoire. Elle est donc fermée
 * pour de bon après un délai, puis recréée à la demande (cf. showMainWindow).
 * Le renderer est interrogé juste avant : au moindre doute sur une saisie en
 * cours, la fenêtre reste masquée et l'essai est refait plus tard.
 *
 * Logique pure, sans Electron : main.ts fournit l'accès à la fenêtre.
 */

/** Délai entre le masquage de la fenêtre et sa libération. */
export const RELEASE_DELAY_MS = 30 * 1000

/** Délai avant un nouvel essai, quand la fenêtre n'a pas pu être libérée. */
export const RELEASE_RETRY_MS = 60 * 1000

/** Ce que la libération attend de la fenêtre principale. */
export interface WindowReleaseHost {
  // Fenêtre masquée, icône présente pour la rouvrir et app qui ne quitte pas
  isReleasable: () => boolean
  // Réponse du renderer : rien d'ouvert ni de saisi qui serait perdu
  isIdle: () => Promise<boolean>
  // Ferme la fenêtre
  release: () => void
}

/** Libération programmée, à annuler quand la fenêtre revient. */
export interface WindowRelease {
  schedule: () => void
  cancel: () => void
}

/**
 * Programme la libération de la fenêtre masquée.
 *
 * @param host Accès à la fenêtre
 */
export function createWindowRelease(host: WindowReleaseHost): WindowRelease {
  let timer: ReturnType<typeof setTimeout> | undefined
  // Change à chaque programmation ou annulation : une réponse du renderer
  // arrivée après la réouverture de la fenêtre ne compte plus
  let generation = 0

  const cancel = () => {
    clearTimeout(timer)
    timer = undefined
    generation++
  }

  const attempt = async () => {
    const current = generation
    if (!host.isReleasable()) return

    const idle = await host.isIdle().catch(() => false)
    if (current !== generation || !host.isReleasable()) return

    if (idle) host.release()
    else timer = setTimeout(() => void attempt(), RELEASE_RETRY_MS)
  }

  const schedule = () => {
    cancel()
    timer = setTimeout(() => void attempt(), RELEASE_DELAY_MS)
  }

  return { schedule, cancel }
}

/**
 * Suite à donner à la fermeture de la dernière fenêtre :
 * - `keep` : l'app continue en arrière-plan, l'icône permet de la rouvrir ;
 * - `stop` : l'app reste ouverte sans tâche de fond (macOS, rouverte par le Dock) ;
 * - `quit` : l'app quitte.
 *
 * @param inTray L'icône de la zone de notification existe et l'app ne quitte pas
 * @param platform Plateforme (`process.platform`)
 */
export function afterAllWindowsClosed(inTray: boolean, platform: string): 'keep' | 'stop' | 'quit' {
  if (inTray) return 'keep'
  return platform === 'darwin' ? 'stop' : 'quit'
}

/**
 * Ouverture de la fenêtre principale au lancement :
 * - `none` : lancement réduit, créée quand l'utilisateur la demande ;
 * - `minimized` : lancement réduit sans icône pour la rouvrir, dans la barre des tâches ;
 * - `shown` : lancement normal.
 *
 * @param hidden L'app est lancée réduite
 * @param inTray L'icône de la zone de notification existe
 * @param requested Fenêtre demandée pendant le démarrage (app lancée une seconde fois)
 */
export function launchWindowMode(hidden: boolean, inTray: boolean, requested: boolean): 'none' | 'minimized' | 'shown' {
  if (!hidden || requested) return 'shown'
  return inTray ? 'none' : 'minimized'
}

/**
 * Route du renderer (historique en hash) dans l'adresse d'une page, pour
 * rouvrir la fenêtre sur la même page.
 *
 * @param url Adresse de la page
 */
export function routeFromUrl(url: string): string {
  const hash = url.indexOf('#')
  const route = hash === -1 ? '' : url.slice(hash + 1)
  return route.startsWith('/') ? route : '/'
}
