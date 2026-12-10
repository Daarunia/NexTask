import {
  computed,
  inject,
  onBeforeUnmount,
  onMounted,
  provide,
  shallowReactive,
  type ComputedRef,
  type InjectionKey,
  type Ref,
} from 'vue'
import { normalizeSearchText, searchTerms } from './search.helper'

/**
 * Recherche de la page Paramètres : la page porte le texte recherché, chaque
 * section l'applique à son titre et à sa description, chaque ligne à son
 * libellé et à sa description. Une section dont le titre correspond garde
 * toutes ses lignes ; sinon elle ne montre que les lignes qui correspondent, et
 * disparaît (sommaire compris) si aucune ne correspond.
 */

/**
 * Vrai si tous les mots recherchés figurent dans l'un des textes réunis, sans
 * casse ni accents. Une recherche vide correspond à tout.
 * @param query Texte saisi
 * @param texts Textes cherchés (libellé, description…), absents ignorés
 */
export function settingsTextMatches(query: string, ...texts: (string | undefined)[]): boolean {
  const terms = searchTerms(query)
  if (!terms.length) return true

  const haystack = normalizeSearchText(texts.filter(Boolean).join(' '))
  return terms.every((term) => haystack.includes(term))
}

/** Contexte fourni par la page aux sections. */
interface SettingsSearchPage {
  query: Ref<string>
  // Sections déclarées, par id : vrai si la section reste affichée
  sections: Map<string, () => boolean>
}

/** Contexte fourni par une section à ses lignes. */
interface SettingsSearchSection {
  query: Ref<string>
  // Vrai si le titre de la section correspond : toutes ses lignes restent affichées
  showAll: ComputedRef<boolean>
  // Lignes déclarées : vrai si la ligne correspond
  rows: Set<() => boolean>
}

const PAGE_KEY: InjectionKey<SettingsSearchPage> = Symbol('settingsSearchPage')
const SECTION_KEY: InjectionKey<SettingsSearchSection> = Symbol('settingsSearchSection')

/**
 * Fournit la recherche aux sections de la page Paramètres.
 * @param query Texte recherché
 * @returns Visibilité d'une section par son id (vraie si elle n'est pas déclarée)
 */
export function provideSettingsSearch(query: Ref<string>) {
  const sections = shallowReactive(new Map<string, () => boolean>())
  provide(PAGE_KEY, { query, sections })
  return (id: string) => sections.get(id)?.() ?? true
}

/**
 * Applique la recherche à une section, et la fournit à ses lignes.
 * @param id Id de la section (celui du sommaire), absent hors sommaire
 * @param title Titre de la section
 * @param description Description de la section
 * @returns Vrai si la section reste affichée
 */
export function useSettingsSearchSection(
  id: () => string | undefined,
  title: () => string,
  description: () => string | undefined,
): ComputedRef<boolean> {
  const page = inject(PAGE_KEY, null)
  const query = computed(() => page?.query.value ?? '')
  const rows = shallowReactive(new Set<() => boolean>())

  const showAll = computed(() => settingsTextMatches(query.value, title(), description()))
  const visible = computed(() => showAll.value || [...rows].some((matches) => matches()))

  provide(SECTION_KEY, { query, showAll, rows })

  // Déclarée sous l'id lu au montage, attribut posé par la page
  let registeredId: string | undefined
  onMounted(() => {
    registeredId = id()
    if (page && registeredId) page.sections.set(registeredId, () => visible.value)
  })
  onBeforeUnmount(() => {
    if (page && registeredId) page.sections.delete(registeredId)
  })

  return visible
}

/**
 * Applique la recherche à une ligne de réglage.
 * @param label Libellé de la ligne
 * @param description Description de la ligne
 * @returns Vrai si la ligne reste affichée
 */
export function useSettingsSearchRow(label: () => string, description: () => string | undefined): ComputedRef<boolean> {
  const section = inject(SECTION_KEY, null)
  const matches = computed(() => settingsTextMatches(section?.query.value ?? '', label(), description()))

  const declared = () => matches.value
  onMounted(() => section?.rows.add(declared))
  onBeforeUnmount(() => section?.rows.delete(declared))

  return computed(() => !section || section.showAll.value || matches.value)
}
