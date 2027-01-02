<template>
  <div class="mobile-shell">
    <!-- Serveur injoignable : nouvel essai sans perdre la page -->
    <ServerBanner />

    <main class="mobile-main">
      <div v-if="boardDataStatus === 'loading'" class="mobile-center"><ProgressSpinner /></div>
      <div v-else-if="boardDataStatus === 'error'" data-testid="board-load-error" class="mobile-center">
        <p>{{ t('board.loadFailedDetail') }}</p>
        <Button :label="t('common.retry')" icon="pi pi-refresh" @click="loadBoardData" />
      </div>
      <router-view v-else />
    </main>

    <!-- Retiré des écrans ouverts depuis un autre, qui ont leur bouton retour -->
    <BottomNav v-if="!parent || MAIN_ROUTES.has(parent)" />

    <TaskHost />

    <Toast position="bottom-center" />
    <UndoToast />
    <ActionToast />

    <!-- Note ouverte depuis une mention -->
    <NotePeek v-if="NotePeek" />

    <ConfirmPopup :ref="registerConfirmPopup" data-testid="confirm-popup" />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, watch } from 'vue'
import Button from 'primevue/button'
import ConfirmPopup from 'primevue/confirmpopup'
import ProgressSpinner from 'primevue/progressspinner'
import Toast from 'primevue/toast'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import ActionToast from '../renderer/components/ActionToast.vue'
import UndoToast from '../renderer/components/UndoToast.vue'
import ServerBanner from '../renderer/components/server/ServerBanner.vue'
import { useNoteStore } from '../renderer/stores/Note'
import { useSettingsStore } from '../renderer/stores/Settings'
import { useTagStore } from '../renderer/stores/Tag'
import { useTaskStore } from '../renderer/stores/Task'
import { useBoardFilterStore } from '../renderer/stores/BoardFilter'
import { registerConfirmPopup } from '../renderer/utils/confirm.helper'
import { installExternalChanges } from '../renderer/utils/externalChanges.helper'
import { getLogger } from '../renderer/utils/logger'
import { useOnDemandComponent } from '../renderer/utils/onDemand.helper'
import { syncReminders } from './bridge/notifications'
import { installStatusBar } from './bridge/statusBar'
import BottomNav from './components/BottomNav.vue'
import TaskHost from './components/TaskHost.vue'
import { installBackButton } from './utils/backButton'
import { boardDataStatus, loadBoardData } from './utils/boardData'
import { plannedReminders } from './utils/reminders'
import { openTask } from './utils/taskSheets'

/**
 * Coquille de l'app Android, équivalent d'AppShell : navigation du bas, données
 * communes, feuilles de tâche, messages et écoute des événements du téléphone.
 */

// Écrans de la navigation du bas ; les autres (recherche, archives, détail) la masquent
const MAIN_ROUTES = new Set<unknown>(['Home', 'Planning', 'Notes', 'Checklists', 'Settings'])

const logger = getLogger()
const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const settings = useSettingsStore()
const taskStore = useTaskStore()
const tagStore = useTagStore()
const noteStore = useNoteStore()
const boardFilter = useBoardFilterStore()

// Écran affiché s'il fait partie de la navigation, null pour une note ou un modèle ouvert
const parent = computed(() => (route.params.id ? 'detail' : route.name))

const NotePeek = useOnDemandComponent(
  () => noteStore.peekNoteId !== null,
  () => import('../renderer/components/notes/NotePeek.vue'),
  () => noteStore.closePeek(),
)

// Un tag supprimé sort du filtre
watch(
  () => tagStore.getAllTags,
  () => void boardFilter.pruneDeletedTags().catch((error: unknown) => logger.warn('Filtre non mémorisé :', error)),
)

// Tâche demandée par un rappel touché ou par une note, ouverte une fois les données lues
watch(
  () => [taskStore.taskToOpen, boardDataStatus.value] as const,
  ([taskId, status]) => {
    if (taskId === null || status !== 'ready') return
    taskStore.taskToOpen = null
    const task = taskStore.getAllTasks.find((candidate) => candidate.id === taskId)
    if (task) openTask(task)
  },
  { immediate: true },
)

// Rappels reprogrammés à chaque changement des tâches, du paramètre ou de la langue
watch(
  () =>
    boardDataStatus.value === 'ready'
      ? {
          wanted: settings.notificationsEnabled ? plannedReminders(taskStore.getAllTasks, new Date()) : [],
          texts: { channel: t('mobile.reminderChannel'), title: t('mobile.reminderTitle') },
        }
      : null,
  (planned) => {
    if (planned) void syncReminders(planned.wanted, planned.texts)
  },
  { immediate: true },
)

const stops: (() => void)[] = []

onMounted(() => {
  void settings.load()
  void loadBoardData()
  void noteStore.ensureNotesLoaded()
  void installBackButton(router)
  installStatusBar(() => settings.isDark)

  stops.push(
    globalThis.notifications.onOpenTask((taskId) => taskStore.requestOpenTask(taskId)),
    installExternalChanges(),
  )
  globalThis.notifications
    .takePendingTask()
    .then((taskId) => {
      if (taskId !== null) taskStore.requestOpenTask(taskId)
    })
    .catch((error: unknown) => logger.error('Tâche du rappel impossible à ouvrir :', error))
})

onBeforeUnmount(() => stops.forEach((stop) => stop()))
</script>
