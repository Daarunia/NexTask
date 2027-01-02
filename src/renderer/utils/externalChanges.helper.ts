import { useBoardStore } from '../stores/Board'
import { useChecklistTemplateStore } from '../stores/ChecklistTemplate'
import { useNoteStore } from '../stores/Note'
import { useSavedFilterStore } from '../stores/SavedFilter'
import { useSettingsStore } from '../stores/Settings'
import { useStageStore } from '../stores/Stage'
import { useTagStore } from '../stores/Tag'
import { useTaskStore } from '../stores/Task'
import { hasPendingWrites, startedWriteCount } from './api.helper'
import { getLogger } from './logger'
import { usesRemoteServer } from './server.helper'

/**
 * Données changées hors de la fenêtre, par un assistant IA (MCP) ou par un
 * autre client du même serveur (NexTask Client) : les caches sont relus, puis
 * les pages remises à jour (cf. `externalRevision` du store des tâches).
 */

/** Attente entre deux vérifications qu'aucun geste ni enregistrement n'est en cours. */
const BUSY_DELAY_MS = 200

/**
 * Vrai si une relecture gênerait l'utilisateur : glisser-déposer en cours, ou
 * écriture que le serveur n'a pas encore acceptée (la relecture l'annulerait à l'écran)
 */
function isBusy(): boolean {
  return hasPendingWrites() || document.documentElement.classList.contains('is-dragging')
}

/**
 * Relit les caches, puis le signale aux pages. Les filtres, modèles et réglages
 * ne changent ailleurs qu'avec un autre client : un assistant n'y a pas accès.
 */
async function reload(): Promise<void> {
  const savedFilterStore = useSavedFilterStore()
  const templateStore = useChecklistTemplateStore()

  await Promise.all([
    useBoardStore().loadAllBoards(true),
    useStageStore().loadAllStages(true),
    useTagStore().loadAllTags(true),
    useNoteStore().loadAllNotes(true),
    ...(usesRemoteServer
      ? [
          useSettingsStore().reloadServerSettings(),
          // Relus seulement s'ils ont déjà servi, leur page les charge sinon
          savedFilterStore.allEntities ? savedFilterStore.loadAllSavedFilters(true) : undefined,
          templateStore.allEntities ? templateStore.loadAllTemplates(true) : undefined,
        ]
      : []),
  ])
  useTaskStore().externalRevision++
}

/**
 * Suit les changements venus d'ailleurs. Une relecture à la fois : un
 * changement arrivé pendant l'une en demande une autre, comme une écriture de
 * la fenêtre partie entre-temps, que la relecture a pu ne pas voir. Un échec
 * garde l'affichage en place, le prochain changement relira.
 * @returns Fonction qui arrête le suivi
 */
export function installExternalChanges(): () => void {
  let stopped = false
  let running = false
  let requested = false

  async function run() {
    requested = true
    if (running) return
    running = true
    try {
      while (requested && !stopped) {
        if (isBusy()) {
          await new Promise((resolve) => setTimeout(resolve, BUSY_DELAY_MS))
          continue
        }
        requested = false
        const writes = startedWriteCount()
        await reload()
        if (startedWriteCount() !== writes) requested = true
      }
    } catch (error) {
      getLogger().warn('Relecture des données changées ailleurs impossible :', error)
    } finally {
      running = false
    }
  }

  const stopListening = globalThis.server.onDataChanged(() => void run())
  return () => {
    stopped = true
    stopListening()
  }
}
