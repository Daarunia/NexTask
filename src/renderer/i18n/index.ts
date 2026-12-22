import { type App, ref } from 'vue'
import { createI18n } from 'vue-i18n'
import { INTL_LOCALES, type Locale } from '@core/shared/settings.constants'
import type { LocaleState } from '@core/shared/i18n.constants'
import { fr, type MessageSchema } from '../locales/fr'
import { primeVueLocale } from '../locales/primevue'

/**
 * Traduction de l'interface (vue-i18n, API Composition). La langue est
 * résolue par le main (paramètre `language` et langues de l'OS) : le renderer
 * la lit avant le montage puis suit ses changements (cf. preload, `i18n`).
 *
 * Seuls le français (repli) et la langue active sont chargés en mémoire.
 *
 * Dans un composant : `const { t } = useI18n()`. Hors composant (helpers,
 * stores) : `t` exporté ici.
 */
/** Catalogue de l'interface de chaque langue prise en charge, importé à la demande. */
const CATALOGS: Record<Locale, () => Promise<MessageSchema>> = {
  fr: async () => fr,
  en: async () => (await import('../locales/en')).en,
  es: async () => (await import('../locales/es')).es,
  pt: async () => (await import('../locales/pt')).pt,
  zh: async () => (await import('../locales/zh')).zh,
}

/**
 * Textes de l'interface dans une langue.
 *
 * @param locale Langue prise en charge
 */
export function loadCatalog(locale: Locale): Promise<MessageSchema> {
  return CATALOGS[locale]()
}

export const i18n = createI18n<[MessageSchema], Locale, false>({
  legacy: false,
  locale: 'fr',
  fallbackLocale: 'fr',
  // Les autres langues s'ajoutent à leur première utilisation (cf. applyLocale)
  messages: { fr } as Record<Locale, MessageSchema>,
  // Avertissements de clé manquante gardés en dev seulement
  missingWarn: import.meta.env.DEV,
  fallbackWarn: false,
})

/** Traduction hors composant. */
export const t = i18n.global.t

// Langue que donnerait le choix « système », affichée dans les Paramètres
const systemLocale = ref<Locale>('fr')

/**
 * Nom de chaque langue dans sa propre langue, pour qu'une personne qui ne lit
 * pas la langue affichée retrouve la sienne.
 */
export const LANGUAGE_NAMES: Record<Locale, string> = {
  fr: 'Français',
  en: 'English',
  es: 'Español',
  pt: 'Português',
  zh: '简体中文',
}

// Application Vue, pour la locale de PrimeVue
let vueApp: App | null = null

// Dernier changement de langue demandé : un catalogue chargé après une demande
// plus récente est ignoré
let lastChange = 0

/** Langue active. */
export function currentLocale(): Locale {
  return i18n.global.locale.value
}

/** Langue de l'OS, rapprochée des langues prises en charge. */
export function currentSystemLocale(): Locale {
  return systemLocale.value
}

/** Locale `Intl` de la langue active (`fr-FR`, `en-US`), pour les dates. */
export function intlLocale(): string {
  return INTL_LOCALES[currentLocale()]
}

/**
 * Applique une langue, une fois ses textes chargés : interface, composants
 * PrimeVue (calendrier, listes vides) et attribut `lang` de la page.
 *
 * @param state Langue active et langue de l'OS, envoyées par le main
 */
export async function applyLocale(state: LocaleState): Promise<void> {
  lastChange++
  const change = lastChange
  systemLocale.value = state.systemLocale

  i18n.global.setLocaleMessage(state.locale, await loadCatalog(state.locale))
  if (change !== lastChange) return

  i18n.global.locale.value = state.locale
  document.documentElement.lang = state.locale

  const primevue = vueApp?.config.globalProperties.$primevue
  if (primevue) primevue.config.locale = primeVueLocale(state.locale, primevue.config.locale)
}

/**
 * Installe vue-i18n, applique la langue résolue par le main puis suit ses
 * changements. À appeler après PrimeVue et avant le montage, pour un premier
 * affichage directement dans la bonne langue.
 *
 * @param app Application Vue
 */
export async function setupI18n(app: App): Promise<void> {
  vueApp = app
  app.use(i18n)

  // Suivi avant la première lecture : un changement reçu pendant le chargement
  // des textes n'est pas perdu
  globalThis.appLocale.onChanged((state) => void applyLocale(state))

  try {
    await applyLocale(await globalThis.appLocale.getState())
  } catch {
    // Pont ou textes indisponibles : l'interface reste en français, langue de repli
    await applyLocale({ locale: 'fr', systemLocale: 'fr' })
  }
}
