import { ref } from 'vue'
import { useBoardStore } from '../../renderer/stores/Board'
import { useBoardFilterStore } from '../../renderer/stores/BoardFilter'
import { useSettingsStore } from '../../renderer/stores/Settings'
import { useStageStore } from '../../renderer/stores/Stage'
import { useTagStore } from '../../renderer/stores/Tag'
import { getLogger } from '../../renderer/utils/logger'

/** État du chargement des tableaux, colonnes, tâches et tags, communs à tous les écrans. */
export const boardDataStatus = ref<'loading' | 'error' | 'ready'>('loading')

/** Charge les données des écrans (les tâches arrivent avec les colonnes). À appeler dans l'app montée. */
export async function loadBoardData(): Promise<void> {
  boardDataStatus.value = 'loading'
  try {
    await Promise.all([
      useBoardStore().loadAllBoards(),
      useStageStore().loadAllStages(),
      useTagStore().loadAllTags(),
      // Paramètres attendus aussi : ils portent le filtre mémorisé et le dernier tableau
      useSettingsStore().whenLoaded(),
    ])
  } catch (error) {
    getLogger().error('Erreur lors du chargement du tableau :', error)
    boardDataStatus.value = 'error'
    return
  }
  boardDataStatus.value = 'ready'
  await useBoardFilterStore()
    .restoreTags()
    .catch((error: unknown) => getLogger().warn('Filtre mémorisé non repris :', error))
}
