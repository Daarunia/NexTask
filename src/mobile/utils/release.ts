import { Browser } from '@capacitor/browser'
import { ref } from 'vue'
import { getLogger } from '../../renderer/utils/logger'

/** Version de l'app, fixée à la compilation (cf. vite.mobile.config.ts). */
declare const __APP_VERSION__: string

export const APP_VERSION = __APP_VERSION__

const LATEST_RELEASE_API = 'https://api.github.com/repos/Daarunia/NexTask/releases/latest'
const RELEASES_PAGE = 'https://github.com/Daarunia/NexTask/releases/latest'

/**
 * Vrai si une version est plus récente qu'une autre, numéro par numéro.
 *
 * @param candidate Version publiée, « v » facultatif
 * @param current Version installée
 */
export function isNewer(candidate: string, current: string): boolean {
  const parts = (version: string) => version.replace(/^v/, '').split('.').map(Number)
  const [a, b] = [parts(candidate), parts(current)]
  for (let index = 0; index < 3; index++) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0)
    if (difference) return difference > 0
  }
  return false
}

/** Version plus récente publiée sur GitHub, null si l'app est à jour ou si la recherche a échoué. */
export const newVersion = ref<string | null>(null)

let checked = false

/** Cherche une nouvelle version, une fois par lancement. Android n'installe pas un APK sans l'utilisateur. */
export async function checkRelease(): Promise<void> {
  if (checked || import.meta.env.DEV) return
  checked = true
  try {
    const response = await fetch(LATEST_RELEASE_API)
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const { tag_name: tag } = (await response.json()) as { tag_name: string }
    if (isNewer(tag, APP_VERSION)) newVersion.value = tag.replace(/^v/, '')
  } catch (error) {
    checked = false
    getLogger().warn('Recherche de nouvelle version impossible :', error)
  }
}

/** Ouvre la page de la dernière version, avec l'APK à télécharger. */
export async function openReleasePage(): Promise<void> {
  await Browser.open({ url: RELEASES_PAGE })
}
