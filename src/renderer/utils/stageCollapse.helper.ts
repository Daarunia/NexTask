import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSettingsStore } from '../stores/Settings'
import { useStageStore } from '../stores/Stage'
import { useErrorToast } from './toast.helper'

/**
 * Colonnes repliées après le repli ou le dépliage d'une colonne. Les ids des
 * colonnes supprimées depuis sont oubliés au passage.
 * @param current Colonnes repliées enregistrées
 * @param existing Ids des colonnes existantes, tous tableaux confondus
 * @param stageId Colonne repliée ou dépliée
 * @param collapsed Vrai pour la replier
 */
export function collapsedIdsAfter(
  current: readonly number[],
  existing: ReadonlySet<number>,
  stageId: number,
  collapsed: boolean,
): number[] {
  const ids = current.filter((id) => id !== stageId && existing.has(id))
  if (collapsed) ids.push(stageId)
  return ids
}

/**
 * Colonnes repliées en bande étroite, mémorisées dans les paramètres.
 */
export function useStageCollapse() {
  const settings = useSettingsStore()
  const stageStore = useStageStore()
  const { t } = useI18n()
  const showError = useErrorToast()

  const collapsedStageIds = computed(() => new Set(settings.collapsedStageIds))

  /**
   * Vrai si la colonne est repliée en bande étroite.
   * @param stageId Id de la colonne
   */
  function isCollapsed(stageId: number): boolean {
    return collapsedStageIds.value.has(stageId)
  }

  /**
   * Replie ou déplie une colonne et mémorise l'état. Les ids des autres
   * tableaux restent, car le filtre porte sur les colonnes du store, tous
   * tableaux confondus.
   * @param stageId Id de la colonne
   * @param collapsed Vrai pour la replier
   */
  async function setStageCollapsed(stageId: number, collapsed: boolean) {
    const existing = new Set(stageStore.getAllStages.map((stage) => stage.id))
    const ids = collapsedIdsAfter(settings.collapsedStageIds, existing, stageId, collapsed)

    try {
      await settings.set('collapsedStageIds', ids)
    } catch {
      showError(t('board.collapseNotSaved'))
    }
  }

  return { isCollapsed, setStageCollapsed }
}
