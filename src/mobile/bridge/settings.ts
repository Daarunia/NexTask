import { Preferences } from '@capacitor/preferences'
import type { LocaleState } from '@core/shared/i18n.constants'
import { resolveLocale, systemLocale } from '@core/shared/locale.helper'
import { type AppSettings, DEFAULT_SETTINGS } from '@core/shared/settings.constants'
import { getLogger } from '../../renderer/utils/logger'

/**
 * Réglages de l'appareil (thème, langue, dernier tableau…), gardés dans les
 * préférences d'Android. Les réglages « données » sont ceux du serveur, comme
 * pour NexTask Client (cf. stores/Settings).
 */

const SETTINGS_KEY = 'settings'

let current: AppSettings = { ...DEFAULT_SETTINGS }
const localeListeners = new Set<(state: LocaleState) => void>()

/** Langue appliquée, et celle que donnerait le choix « système ». */
function localeState(): LocaleState {
  const languages = navigator.languages
  return { locale: resolveLocale(current.language, languages), systemLocale: systemLocale(languages) }
}

/** Enregistre les réglages, et prévient d'un changement de langue. */
async function save(next: AppSettings): Promise<void> {
  const languageChanged = next.language !== current.language
  current = next
  await Preferences.set({ key: SETTINGS_KEY, value: JSON.stringify(next) })
  if (languageChanged) for (const listener of localeListeners) listener(localeState())
}

/** Lit les réglages enregistrés. Illisibles, ils reprennent leurs valeurs par défaut. */
async function load(): Promise<void> {
  const { value } = await Preferences.get({ key: SETTINGS_KEY })
  if (!value) return
  try {
    current = { ...DEFAULT_SETTINGS, ...(JSON.parse(value) as Partial<AppSettings>) }
  } catch (error) {
    getLogger().warn('[réglages] Réglages illisibles, valeurs par défaut reprises :', error)
  }
}

/** Réglages en cours, pour les autres ponts (rappels). */
export function currentSettings(): AppSettings {
  return current
}

/** Installe les ponts `settings` et `appLocale`, réglages lus. */
export async function installSettings(): Promise<void> {
  await load()

  globalThis.settings = {
    getAll: async () => ({ ...current }),
    // Copie par JSON : une valeur réactive de Vue ne doit pas rester partagée
    set: (key, value) => save({ ...current, [key]: JSON.parse(JSON.stringify(value)) as typeof value }),
    reset: async () => {
      await save({ ...DEFAULT_SETTINGS })
      return { ...current }
    },
  }

  globalThis.appLocale = {
    getState: async () => localeState(),
    onChanged: (callback) => {
      localeListeners.add(callback)
      return () => localeListeners.delete(callback)
    },
  }
}
