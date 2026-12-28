import { app } from 'electron'
import Logger from 'electron-log'
import { IS_TEST } from '../constants.js'
import { DEFAULT_SETTINGS } from '../../core/shared/settings.constants.js'
import { settingsStore } from '../stores/settings.js'

/**
 * Accélération matérielle selon le paramètre. Coupée, le processus GPU de
 * Chromium occupe bien moins de mémoire, au prix d'un rendu fait par le processeur.
 *
 * Electron ne permet de la couper qu'avant `ready` : un changement du paramètre
 * attend le prochain lancement, et la page Paramètres propose de redémarrer.
 *
 * En mode test, le rendu ne change jamais et le lancement est réputé fait avec
 * la valeur par défaut, celle que chaque reset rétablit.
 */
const enabledAtLaunch = IS_TEST ? DEFAULT_SETTINGS.hardwareAcceleration : settingsStore.get('hardwareAcceleration')

/**
 * Coupe l'accélération matérielle si le paramètre le demande. À appeler avant
 * l'événement `ready`, Electron levant une erreur ensuite.
 */
export function applyHardwareAcceleration(): void {
  if (IS_TEST || enabledAtLaunch) return
  app.disableHardwareAcceleration()
  Logger.info('[system] Accélération matérielle désactivée')
}

/**
 * Valeur du paramètre au lancement en cours, comparée par le renderer à la
 * valeur enregistrée.
 */
export function wasHardwareAccelerationEnabledAtLaunch(): boolean {
  return enabledAtLaunch
}
