import type { BrowserWindow } from 'electron'

/**
 * Écritures faites ailleurs que dans la fenêtre principale : par un assistant IA
 * (cf. mcp.ts) ou par un autre client du même serveur (cf. backend/remote.ts).
 */

/** Délai de regroupement des écritures avant d'avertir la fenêtre principale. */
const DATA_CHANGED_DELAY_MS = 300

/**
 * Crée l'avertissement de la fenêtre principale, envoyé une fois une série
 * d'écritures terminée : elle relit alors ses données. Sans fenêtre, rien à
 * faire : la prochaine lira tout à son ouverture.
 *
 * @param getMainWindow Fenêtre principale du moment
 * @returns Fonction à appeler à chaque écriture
 */
export function createDataChangedNotifier(getMainWindow: () => BrowserWindow | null): () => void {
  let timer: NodeJS.Timeout | null = null
  return () => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
      const window = getMainWindow()
      if (window && !window.isDestroyed()) window.webContents.send('data:changed')
    }, DATA_CHANGED_DELAY_MS)
  }
}
