<template>
  <p v-if="showFilterEmpty" data-testid="filter-empty" class="filter-empty">{{ t('board.filterNoMatch') }}</p>

  <div
    class="flex h-4/5 pt-8 overflow-x-auto ml-4 before:content-[''] before:flex-1 after:content-[''] after:flex-1 pb-4 select-none"
    ref="scrollContainer"
    data-testid="board-scroll"
  >
    <draggable
      v-model="stagesLocal"
      itemKey="id"
      v-bind="DND_OPTIONS"
      class="flex gap-4"
      handle=".stage-handle"
      @start="setDragging(true)"
      @end="onStagesDrop"
    >
      <!-- Pas de commentaire à la racine du slot : gardé en dev, vuedraggable y voit
           un second enfant (« Item slot must have only one child »). -->
      <template #item="{ element: stage }">
        <KanbanStageColumn
          :stage="stage"
          :collapsed="isCollapsed(stage.id)"
          :count="stageCount(stage.id)"
          :editing="editingStageId === stage.id"
          @expand="setStageCollapsed(stage.id, false)"
          @start-rename="editingStageId = stage.id"
          @rename="(name) => onStageRenamed(stage, name)"
          @cancel-rename="editingStageId = null"
          @menu="(event) => stageMenu?.toggle(event, stage)"
        >
          <KanbanStageTaskList
            :tasks="visibleLists.get(stage.id) ?? []"
            :filterActive="filterActive"
            @tasks-drop="onTasksDrop"
            @edit-task="openEditTaskDialog(stage.id, $event)"
            @archive-task="archiveTask"
            @remove-tag="removeTagFromTask"
            @check-item="checkChecklistItem"
            @card-menu="openCardMenu"
            @move-card="moveCardByKey"
            @create-task="openCreateTaskDialog(stage.id)"
          />
        </KanbanStageColumn>
      </template>
    </draggable>

    <KanbanAddStage :boardId="boardId" :position="stagesLocal.length" @created="onStageCreated" />
  </div>

  <!-- Menu des colonnes, partagé (une seule instance) -->
  <KanbanStageMenu
    ref="stageMenu"
    :lists="taskLists"
    @collapse="(stage) => setStageCollapsed(stage.id, true)"
    @color="setStageColor"
    @rename="(stage) => (editingStageId = stage.id)"
    @sort="sortStage"
    @archive-tasks="archiveStageTasks"
    @delete="deleteStage"
  />

  <!-- Menu contextuel des cartes, partagé de même -->
  <KanbanCardMenu
    ref="cardMenu"
    :boardId="boardId"
    :stages="stagesLocal"
    @open="openTask"
    @duplicate="duplicateTask"
    @toggle-tag="toggleTaskTag"
    @priority="setPriority"
    @start-date="setStartDate"
    @due-date="setDueDate"
    @move="moveTask"
    @move-board="moveTaskToBoard"
    @archive="askArchiveTask"
  />

  <KanbanTaskDialog
    v-if="KanbanTaskDialog"
    v-model="showDialog"
    :stageId="stageDialog ?? 0"
    :editTask="editTask"
    :position="positionDialog"
    :creationMode="creationMode"
    :defaultTags="defaultTagsDialog"
    @task-saved="onTaskSaved"
    @archive-task="archiveTask"
    @duplicate-task="duplicateTask"
  />
</template>

<script setup lang="ts">
import { ref, computed, onBeforeUnmount } from 'vue'
import draggable from 'vuedraggable'
import KanbanCardMenu from './KanbanCardMenu.vue'
import KanbanStageColumn from './KanbanStageColumn.vue'
import KanbanStageMenu from './KanbanStageMenu.vue'
import KanbanAddStage from './KanbanAddStage.vue'
import KanbanStageTaskList from './KanbanStageTaskList.vue'
import { useTaskStore } from '../../stores/Task'
import { useStageStore } from '../../stores/Stage'
import { useBoardStore } from '../../stores/Board'
import { useSettingsStore } from '../../stores/Settings'
import { useBoardFilterStore } from '../../stores/BoardFilter'
import { Task } from '../../types/task.types'
import { Stage } from '../../types/stage.types'
import type { TagSelection } from '../../types/tag.types'
import { getLogger } from '../../utils/logger'
import { useBoardLists, type TaskLocation } from '../../utils/boardLists.helper'
import { useErrorToast } from '../../utils/toast.helper'
import { useTaskActions, type TaskCardLocation } from '../../utils/taskActions.helper'
import { sortStagesByPosition, useStageOrder, useTaskOrder } from '../../utils/boardOrder.helper'
import { useStageCollapse } from '../../utils/stageCollapse.helper'
import { useStageActions } from '../../utils/stageActions.helper'
import { useCardChecklist } from '../../utils/cardChecklist.helper'
import { useBoardShortcuts } from '../../utils/boardShortcuts.helper'
import { useBoardSync } from '../../utils/boardSync.helper'
import { isFilterEmpty, stageCountLabel, visibleTaskLists } from '../../utils/boardVisibility.helper'
import { DND_OPTIONS } from '../../constants/dnd.constants'
import { setDragging } from '../../utils/dnd.helper'
import { useOnDemandComponent } from '../../utils/onDemand.helper'
import { useI18n } from 'vue-i18n'

/**
 * Tableau Kanban : colonnes glissables (cf. KanbanStageColumn) et leurs cartes
 * (cf. KanbanStageTaskList), menus partagés, dialogue de tâche. Les colonnes
 * locales (useBoardLists) sont la seule source de vérité après le montage ;
 * l'ordre, les actions sur les colonnes, les raccourcis et la synchronisation
 * avec le reste de l'app sont portés par des composables (utils/*.helper.ts).
 */
const props = defineProps<{
  boardId: number // tableau affiché, celui des colonnes créées
  stages: Stage[] // colonnes du tableau
  tasks: Task[] // tâches actives de ses colonnes
}>()

const logger = getLogger()
const taskStore = useTaskStore()
const stageStore = useStageStore()
const boardStore = useBoardStore()
const settings = useSettingsStore()
const boardFilter = useBoardFilterStore()
const { t } = useI18n()
const showError = useErrorToast()

const scrollContainer = ref<HTMLElement | null>(null)
const showDialog = ref(false)
const positionDialog = ref(0)
const editTask = ref<Task | null>(null)
const creationMode = ref(true)
// Dialogue de tâche (formulaire, validation, calendrier) chargé à sa première ouverture
const KanbanTaskDialog = useOnDemandComponent(
  () => showDialog.value,
  () => import('./KanbanTaskDialog.vue'),
  () => (showDialog.value = false),
)

const board = useBoardLists()
const taskLists = board.lists // colonnes locales, seule source de vérité après le montage

const stageDialog = ref<number | null>(null)
const stagesLocal = ref<Stage[]>([])
const stageMenu = ref<InstanceType<typeof KanbanStageMenu> | null>(null)
const editingStageId = ref<number | null>(null) // colonne en cours de renommage
const defaultTagsDialog = ref<TagSelection[]>([]) // tags pré-remplis à la création
const cardMenu = ref<InstanceType<typeof KanbanCardMenu> | null>(null)

/**
 * Place d'une carte dans les colonnes locales, pour les actions communes.
 * @param location Place renvoyée par les colonnes locales
 */
function cardLocation(location: TaskLocation | null): TaskCardLocation | null {
  return location && { task: location.list[location.index], stageId: location.stageId }
}

// Actions communes avec le Planning, appliquées aux colonnes locales
const {
  filterTagSelection,
  updateTagCounts,
  changeTaskTags,
  toggleTaskTag,
  setStartDate,
  setDueDate,
  setPriority,
  moveTaskToBoard,
  archiveTask,
  askArchiveTask,
  undoArchive,
  duplicateTask,
} = useTaskActions({
  find: (taskId) => cardLocation(board.find(taskId)),
  insert: board.insert,
  remove: (taskId) => cardLocation(board.remove(taskId)),
  update: board.update,
  open: openTask,
  // Annulé depuis le tableau d'arrivée (Ctrl+Z après en avoir changé), où la carte
  // est encore affichée, le tableau d'origine est réaffiché avec elle
  onMoveToBoardUndone: async (boardId) => {
    if (unmounted && boardStore.current?.id === boardId) await boardStore.select(props.boardId)
  },
})

// Filtre actif (texte ou tags) : le DnD des tâches est alors désactivé
const filterActive = computed(() => boardFilter.isActive)

// Colonnes telles qu'affichées, taskLists restant la liste complète (cf. visibleTaskLists)
const visibleLists = computed(() =>
  visibleTaskLists(taskLists, filterActive.value, (task) => boardFilter.matches(task)),
)

// Filtre actif sans aucune carte visible
const showFilterEmpty = computed(() => isFilterEmpty(visibleLists.value, filterActive.value))

/**
 * Compteur d'une colonne : cartes visibles, sur le total quand un filtre est actif.
 * @param stageId Id de la colonne
 */
function stageCount(stageId: number): string {
  const visible = visibleLists.value.get(stageId)?.length ?? 0
  return stageCountLabel(visible, filterActive.value ? (taskLists.get(stageId)?.length ?? 0) : null)
}

/** Ids des colonnes, dans l'ordre affiché. */
function stageIds(): number[] {
  return stagesLocal.value.map((stage) => stage.id)
}

const { isCollapsed, setStageCollapsed } = useStageCollapse()

const { saveTaskOrder, onTasksDrop, moveTask, moveCardByKey, sortStage } = useTaskOrder({
  board,
  stageIds,
  expandedStageIds: () => stageIds().filter((id) => !isCollapsed(id)),
  filterActive: () => filterActive.value,
})

const { onStagesDrop } = useStageOrder(stagesLocal)

const { renameStage, setStageColor, archiveStageTasks, deleteStage } = useStageActions({
  stages: stagesLocal,
  board,
  isCollapsed,
  setStageCollapsed,
  undoArchive,
})

const { checkChecklistItem } = useCardChecklist(board, archiveTask)

stagesLocal.value = sortStagesByPosition(props.stages)
board.build(stageIds(), props.tasks)

useBoardSync({
  board,
  boardId: () => props.boardId,
  // Colonnes et cartes reconstruites depuis les caches
  reload: () => {
    const stages = stageStore.getStagesOfBoard(props.boardId)
    const ids = new Set(stages.map((stage) => stage.id))
    stagesLocal.value = sortStagesByPosition(stages)
    board.build(
      stageIds(),
      taskStore.getAllTasks.filter((task) => ids.has(task.stageId)),
    )
  },
  openTask,
})

useBoardShortcuts({
  scrollContainer,
  isBlocked: () => showDialog.value,
  stageIds,
  isCollapsed,
  createTask: openCreateTaskDialog,
})

/**
 * Ouverture de la boite de dialogue en mode création. Ignorée si une ouverture
 * est déjà en cours : à la première, le dialogue se charge avant de s'afficher.
 * @param stageId Id de la colonne parent
 */
function openCreateTaskDialog(stageId: number) {
  if (showDialog.value) return
  logger.debug('Ouverture création', { stageId })

  stageDialog.value = stageId
  // Position calculée sur la colonne complète, pas sur la vue filtrée : en
  // haut, les autres cartes sont décalées une fois la tâche créée
  positionDialog.value = settings.newTaskPosition === 'top' ? 0 : (taskLists.get(stageId)?.length ?? 0)
  defaultTagsDialog.value = filterTagSelection()
  editTask.value = null
  creationMode.value = true
  showDialog.value = true
}

/**
 * Ouverture de la boite de dialogue en mode édition, ignorée comme en création
 * si une ouverture est déjà en cours
 * @param stageId Id de la colonne parent
 */
function openEditTaskDialog(stageId: number, task: Task) {
  if (showDialog.value) return
  logger.debug('Ouverture édition', { stageId, task })

  // Pas de position à l'édition : l'enregistrement ne déplace pas la carte
  stageDialog.value = stageId
  editTask.value = task
  creationMode.value = false
  showDialog.value = true
}

/**
 * Retire un tag d'une tâche directement depuis sa carte (croix au survol du chip)
 * @param task Tâche de la carte
 * @param tagId Tag à retirer
 */
async function removeTagFromTask(task: Task, tagId: number) {
  if (!(await changeTaskTags(task, (ids) => ids.filter((id) => id !== tagId)))) {
    showError(t('board.tagRemoveFailed'), t('board.tagRemoveFailedDetail'))
  }
}

/**
 * Ouvre le menu contextuel d'une carte, à la place du clic droit (ou sous le
 * titre, ouvert au clavier).
 * @param event Clic droit, ou touche Menu sur le titre
 * @param task Tâche de la carte
 */
function openCardMenu(event: MouseEvent, task: Task) {
  const location = board.find(task.id)
  if (!location) return
  cardMenu.value?.show(event, location.list[location.index], {
    stageId: location.stageId,
    index: location.index,
    count: location.list.length,
  })
}

// Kanban démonté (autre tableau, autre page), cf. onMoveToBoardUndone
let unmounted = false
onBeforeUnmount(() => (unmounted = true))

/**
 * Ouvre une carte du tableau en édition, retrouvée par id. Ignorée si elle a
 * quitté le tableau, ou si le dialogue est déjà ouvert (la saisie en cours
 * n'est pas remplacée).
 * @param taskId Id de la tâche
 */
function openTask(taskId: number) {
  const location = board.find(taskId)
  if (!location || showDialog.value) return
  openEditTaskDialog(location.stageId, location.list[location.index])
}

/**
 * Save depuis dialog
 */
async function onTaskSaved(task: Task) {
  const newTagIds = (task.tags ?? []).map((tag) => tag.id)

  if (creationMode.value) {
    // Nouvelle carte : insérée à sa position (fin de colonne ou tout en haut,
    // selon le paramètre), sur la colonne complète même sous filtre
    const list = [...(taskLists.get(task.stageId) ?? [])]
    const index = Math.min(task.position, list.length)
    list.splice(index, 0, { ...task })
    taskLists.set(task.stageId, list)
    updateTagCounts([], newTagIds)

    // Insérée avant d'autres cartes : celles-ci sont renumérotées en base
    if (index < list.length - 1 && !(await saveTaskOrder([task.stageId]))) {
      showError(t('board.orderNotSaved'), t('board.orderNotSavedDetail'))
    }
    return
  }

  // Édition : remplacement sur place, dans la colonne où la carte est affichée.
  // Pas de tri par position : celles des autres cartes peuvent être obsolètes
  // tant que la sauvegarde d'un DnD n'a pas abouti.
  const location = board.find(task.id)
  if (!location) return

  const oldTagIds = (location.list[location.index].tags ?? []).map((tag) => tag.id)
  // Documents de la carte gardés : un envoi fini pendant l'enregistrement les a
  // déjà mis à jour, plus récents que ceux de la tâche enregistrée
  board.update(task.id, (current) => ({ ...task, documents: current.documents ?? task.documents }))
  updateTagCounts(oldTagIds, newTagIds)
}

/**
 * Colonne créée en fin de tableau, encore vide.
 * @param stage Colonne enregistrée
 */
function onStageCreated(stage: Stage) {
  stagesLocal.value.push(stage)
  taskLists.set(stage.id, [])
}

/**
 * Nouveau nom validé dans l'en-tête d'une colonne : l'édition se ferme tout de
 * suite, le nom est rétabli si l'enregistrement échoue.
 * @param stage Colonne renommée
 * @param name Nouveau nom, déjà nettoyé
 */
function onStageRenamed(stage: Stage, name: string) {
  editingStageId.value = null
  void renameStage(stage, name)
}
</script>

<style scoped>
@reference "tailwindcss";

.filter-empty {
  @apply text-center pt-6;
  color: var(--p-text-muted-color);
}
</style>
