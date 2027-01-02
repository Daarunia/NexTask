import { SystemBars, SystemBarsStyle } from '@capacitor/core'
import { watch } from 'vue'
import { getLogger } from '../../renderer/utils/logger'

/**
 * Icônes des barres du système lisibles sur le thème de l'app, qui s'étend derrière elles.
 *
 * @param isDark Thème affiché, suivi
 */
export function installStatusBar(isDark: () => boolean): void {
  watch(
    isDark,
    (dark) =>
      void SystemBars.setStyle({ style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch((error: unknown) =>
        getLogger().debug('[mobile] Barres du système inchangées :', error),
      ),
    { immediate: true },
  )
}
