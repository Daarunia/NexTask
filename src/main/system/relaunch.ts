import { app } from 'electron'
import Logger from 'electron-log'
import { IS_TEST } from '../constants.js'
import { relaunchArgs } from './relaunch.helper.js'

/**
 * Redémarrage de l'app, pour ouvrir une autre base (cf. databaseLocation) ou
 * appliquer un paramètre lu au lancement (cf. hardwareAcceleration).
 *
 * `app.quit` passe par `before-quit` : la fenêtre se ferme vraiment, même avec
 * « garder en arrière-plan ». La nouvelle instance n'est lancée qu'à la sortie
 * de celle-ci, une fois le verrou d'instance unique libéré.
 *
 * En mode test, l'app ne redémarre pas : la demande est seulement notée, et
 * les tests la relisent par le pont de test (relaunchRequested).
 */

// Délai avant le redémarrage, le temps que le renderer reçoive la réponse et l'affiche
const RELAUNCH_DELAY_MS = 800

// Redémarrage déjà prévu : une seconde demande lancerait une seconde instance
let relaunchScheduled = false

// Redémarrage demandé depuis le dernier reset (mode test uniquement)
let requestedInTest = false

/**
 * Redémarre l'app après la réponse au renderer.
 */
export function scheduleRelaunch(): void {
  if (IS_TEST) {
    requestedInTest = true
    Logger.info('[redémarrage] Redémarrage simulé en test')
    return
  }

  if (relaunchScheduled) return
  relaunchScheduled = true
  setTimeout(relaunchNow, RELAUNCH_DELAY_MS)
}

/**
 * Redémarre l'app aussitôt. Le verrou de la base est retiré en quittant.
 */
export function relaunchNow(): void {
  Logger.info("[redémarrage] Redémarrage de l'app")
  app.relaunch({ args: relaunchArgs(process.argv) })
  app.quit()
}

/**
 * Vrai si un redémarrage a été demandé depuis le dernier reset (mode test uniquement).
 */
export function wasRelaunchRequested(): boolean {
  return requestedInTest
}

/**
 * Oublie le redémarrage demandé (reset des tests).
 */
export function resetRelaunchForTest(): void {
  requestedInTest = false
}
