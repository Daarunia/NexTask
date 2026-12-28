<script setup lang="ts">
import { onBeforeUnmount, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import Toast from 'primevue/toast'
import ConfirmPopup from 'primevue/confirmpopup'
import Header from './components/Header.vue'
import AppRail from './components/AppRail.vue'
import UndoToast from './components/UndoToast.vue'
import UpdateToast from './components/UpdateToast.vue'
import ActionToast from './components/ActionToast.vue'
import ServerBanner from './components/server/ServerBanner.vue'
import { useSettingsStore } from './stores/Settings'
import { useTaskStore } from './stores/Task'
import { useBoardStore } from './stores/Board'
import { useTagStore } from './stores/Tag'
import { useStageStore } from './stores/Stage'
import { useUpdateStore } from './stores/Update'
import { useNoteStore } from './stores/Note'
import { registerConfirmPopup } from './utils/confirm.helper'
import { useOnDemandComponent } from './utils/onDemand.helper'
import { installSearchShortcut } from './utils/searchShortcut.helper'
import { installWindowIdleCheck } from './utils/windowIdle.helper'
import { getLogger } from './utils/logger'

/**
 * Coquille de la fenêtre principale : en-tête, rail de navigation, notifications
 * et écoute des événements du main, autour de la page affichée. Route parente des
 * pages (cf. router), que la fenêtre d'ajout rapide ne charge pas.
 */

const logger = getLogger()
const settings = useSettingsStore()
const taskStore = useTaskStore()
const boardStore = useBoardStore()
const tagStore = useTagStore()
const stageStore = useStageStore()
const updateStore = useUpdateStore()
const noteStore = useNoteStore()
const router = useRouter()

// Aperçu d'une note, chargé à sa première ouverture
const NotePeek = useOnDemandComponent(
  () => noteStore.peekNoteId !== null,
  () => import('./components/notes/NotePeek.vue'),
  () => noteStore.closePeek(),
)

// Tâches ajoutées depuis la fenêtre d'ajout rapide, reçues par la fenêtre principale
let stopQuickAddListener: (() => void) | undefined

// Occurrences des tâches récurrentes créées par le main
let stopRecurrenceListener: (() => void) | undefined

// Tâche à ouvrir après un clic sur sa notification de rappel
let stopOpenTaskListener: (() => void) | undefined

// Écritures d'un assistant IA par l'accès MCP
let stopDataChangedListener: (() => void) | undefined

// Ctrl+F vers le champ de recherche de la page affichée (cf. useSearchShortcut)
let stopSearchShortcut: (() => void) | undefined

// Réponse au main, qui ferme la fenêtre masquée si rien n'est en cours
let stopWindowIdleCheck: (() => void) | undefined

// Paramètres chargés et appliqués une seule fois, pour toutes les pages de la
// fenêtre (l'ajout rapide, sans coquille, charge les siens)
onMounted(() => {
  void settings.load()

  // État de la mise à jour, pour la section « À propos » et le toast de redémarrage
  void updateStore.load()

  // Notes, pour les mentions des cartes et des descriptions
  void noteStore.ensureNotesLoaded()

  // Cache mis à jour pour toutes les pages, le tableau insère aussi la carte (cf. Kanban)
  stopQuickAddListener = globalThis.quickAdd.onTaskCreated((task) => {
    taskStore.insertCachedTask(task)
    // Tags créés par l'ajout rapide encore inconnus ici, et leur nombre de tâches
    if (task.tags?.length) {
      tagStore.loadAllTags(true).catch((error) => logger.error("Tags de l'ajout rapide non relus :", error))
    }
  })

  // Même chose pour les occurrences, dont les tags gagnent une tâche
  stopRecurrenceListener = globalThis.recurrence.onTasksCreated((tasks) => {
    for (const task of tasks) {
      taskStore.insertCachedTask(task)
      tagStore.adjustTaskCounts(
        (task.tags ?? []).map((tag) => tag.id),
        [],
      )
    }
  })

  // Clic sur une notification qui n'annonçait qu'une tâche, retour au tableau de la tâche, qui l'ouvre
  stopOpenTaskListener = globalThis.notifications.onOpenTask((taskId) => void openNotifiedTask(taskId))
  void openPendingTask()

  // Écritures d'un assistant IA (MCP) : caches relus, puis pages remises à jour
  stopDataChangedListener = globalThis.mcp.onDataChanged(() => void reloadAfterAssistant())

  stopSearchShortcut = installSearchShortcut()

  stopWindowIdleCheck = installWindowIdleCheck()
})

/**
 * Tâche d'une notification cliquée avant le montage de la page (fenêtre
 * recréée par ce clic), gardée par le main jusque-là
 */
async function openPendingTask() {
  try {
    const taskId = await globalThis.notifications.takePendingTask()
    if (taskId !== null) await openNotifiedTask(taskId)
  } catch (error) {
    logger.error('Tâche de la notification impossible à ouvrir :', error)
  }
}

/**
 * Revient au tableau d'une tâche et l'ouvre. Attend les données si la page
 * vient d'être montée : le tableau de la tâche n'est pas connu avant.
 * @param taskId Id de la tâche annoncée par la notification
 */
async function openNotifiedTask(taskId: number) {
  void router.push({ name: 'Home' })
  await settings.whenLoaded()
  await boardDataLoaded()
  await boardStore.showTask(taskId)
}

/**
 * Attend que la page du tableau ait chargé tableaux, colonnes et tâches
 */
function boardDataLoaded(): Promise<void> {
  const isLoaded = () => boardStore.allEntities !== null && stageStore.allEntities !== null
  if (isLoaded()) return Promise.resolve()

  return new Promise((resolve) => {
    const stop = watch(isLoaded, (loaded) => {
      if (!loaded) return
      stop()
      resolve()
    })
  })
}

/**
 * Relit tableaux, colonnes, tâches et tags après les écritures d'un assistant
 * IA, puis le signale aux pages (cf. `externalRevision`). Un échec garde
 * l'affichage en place : la prochaine écriture ou navigation relira.
 */
async function reloadAfterAssistant() {
  try {
    await Promise.all([
      boardStore.loadAllBoards(true),
      stageStore.loadAllStages(true),
      tagStore.loadAllTags(true),
      noteStore.loadAllNotes(true),
    ])
    taskStore.externalRevision++
  } catch (error) {
    logger.warn("Relecture des données après les écritures d'un assistant impossible :", error)
  }
}

onBeforeUnmount(() => {
  stopQuickAddListener?.()
  stopRecurrenceListener?.()
  stopOpenTaskListener?.()
  stopDataChangedListener?.()
  stopSearchShortcut?.()
  stopWindowIdleCheck?.()
  updateStore.stop()
})
</script>

<template>
  <div class="flex flex-col h-screen">
    <!-- Serveur de NexTask Client injoignable : nouvel essai sans perdre la page -->
    <ServerBanner />

    <Header />

    <!-- Rail de navigation à gauche, page à droite, séparés de l'en-tête par un filet -->
    <div class="app-body flex min-h-0 flex-1">
      <AppRail />

      <!-- Hauteur et largeur restantes : chaque page gère son propre défilement -->
      <main class="min-h-0 min-w-0 flex-1">
        <router-view />
      </main>
    </div>

    <!-- Notifications d'erreur (cf. utils/toast.helper.ts) -->
    <Toast position="bottom-right" />

    <!-- Annulation d'une action qui vient d'être faite (cf. useUndoToast) -->
    <UndoToast />

    <!-- Confirmation qui propose une suite, ex. ouvrir un modèle créé (cf. useActionToast) -->
    <ActionToast />

    <!-- Nouvelle version téléchargée, redémarrage proposé (cf. stores/Update) -->
    <UpdateToast />

    <!-- Note ouverte depuis une mention (cf. noteStore.openPeek) -->
    <NotePeek v-if="NotePeek" />

    <!-- Confirmations ancrées sur leur bouton (cf. useConfirm) -->
    <ConfirmPopup :ref="registerConfirmPopup" data-testid="confirm-popup" />
  </div>
</template>

<style scoped>
.app-body {
  border-top: 1px solid var(--p-content-border-color);
}
</style>
