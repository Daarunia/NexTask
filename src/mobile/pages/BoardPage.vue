<template>
  <section class="page" data-testid="board-page">
    <PageHeader>
      <template #title>
        <AppLogo :size="24" class="page-logo" />
        <BoardSwitcher class="flex-1" />
      </template>
      <Button
        icon="pi pi-search"
        text
        rounded
        severity="secondary"
        data-testid="btn-search"
        :badge="boardFilter.isActive ? '•' : undefined"
        :aria-label="t('board.searchLabel')"
        @click="router.push({ name: 'Search' })"
      />
      <Button
        v-if="currentStage"
        icon="pi pi-ellipsis-v"
        text
        rounded
        severity="secondary"
        data-testid="btn-stage-menu"
        aria-haspopup="true"
        :aria-label="t('mobile.stageActions', { name: currentStage.name })"
        @click="stageMenu?.toggle($event, currentStage)"
      />
    </PageHeader>

    <div v-if="boardFilter.isActive" class="filter-bar" data-testid="filter-bar">
      <span class="flex-1">{{ t('mobile.filtered') }}</span>
      <Button :label="t('board.searchClear')" size="small" text @click="clearFilter" />
    </div>

    <template v-if="stages.length">
      <nav ref="tabs" class="stage-tabs" :aria-label="t('quickAdd.stageLabel')">
        <button
          v-for="(stage, index) in stages"
          :key="stage.id"
          type="button"
          :class="['stage-tab', { active: index === current }]"
          :aria-current="index === current ? 'true' : undefined"
          data-testid="stage-tab"
          @click="show(index)"
        >
          <span
            v-if="stage.color"
            class="chip-dot"
            :style="{ backgroundColor: getTagColorStyle(stage.color).swatch }"
          />
          {{ stage.name }}
          <span class="stage-count">{{ visible.get(stage.id)?.length ?? 0 }}</span>
        </button>
      </nav>

      <!-- Une colonne par écran, d'un glissement à l'autre -->
      <div ref="track" class="stage-track" @scroll.passive="onScroll">
        <section
          v-for="(stage, index) in stages"
          :key="stage.id"
          class="stage-panel"
          :aria-label="stage.name"
          :inert="index !== current"
          data-testid="stage-panel"
        >
          <TaskCard v-for="task in visible.get(stage.id)" :key="task.id" :task="task" />
          <p v-if="boardFilter.isActive && !visible.get(stage.id)?.length" class="muted-center">
            {{ t('board.filterNoMatch') }}
          </p>
          <Button
            :label="t('board.addTask')"
            icon="pi pi-plus"
            text
            data-testid="btn-add-task"
            @click="openQuickAdd({ stageId: stage.id })"
          />
        </section>
      </div>
    </template>

    <!-- Tableau sans colonne -->
    <div v-else-if="boardStore.current" class="mobile-center">
      <Button :label="t('board.addStage')" icon="pi pi-plus" @click="nameStage(null)" />
    </div>

    <KanbanStageMenu
      ref="stageMenu"
      :lists="lists"
      compact
      @rename="nameStage"
      @add="nameStage(null)"
      @color="setStageColor"
      @archive-tasks="archiveStageTasks"
      @delete="deleteStage"
    />

    <Dialog
      v-model:visible="naming"
      modal
      :header="namedStage ? t('board.renameStage') : t('board.addStage')"
      class="small-dialog"
    >
      <form class="flex flex-col gap-3" @submit.prevent="saveStageName">
        <InputText
          v-model="stageName"
          autofocus
          data-testid="stage-name-input"
          :placeholder="t('board.stageNamePlaceholder')"
          :aria-label="t('board.stageNamePlaceholder')"
        />
        <Button type="submit" :label="t('common.save')" :disabled="!stageName.trim()" data-testid="btn-save-stage" />
      </form>
    </Dialog>
  </section>
</template>

<script lang="ts">
// Colonne affichée de chaque tableau, retrouvée au retour sur l'écran
const lastStage = new Map<number, number>()
</script>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, shallowReactive, watch } from 'vue'
import Button from 'primevue/button'
import Dialog from 'primevue/dialog'
import InputText from 'primevue/inputtext'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import AppLogo from '../../renderer/components/AppLogo.vue'
import BoardSwitcher from '../../renderer/components/BoardSwitcher.vue'
import KanbanStageMenu from '../../renderer/components/kanban/KanbanStageMenu.vue'
import { getTagColorStyle } from '../../renderer/constants/tag.constants'
import { useBoardStore } from '../../renderer/stores/Board'
import { useBoardFilterStore } from '../../renderer/stores/BoardFilter'
import { useStageStore } from '../../renderer/stores/Stage'
import { useTaskStore } from '../../renderer/stores/Task'
import type { Stage } from '../../renderer/types/stage.types'
import type { Task } from '../../renderer/types/task.types'
import { useStageActions } from '../../renderer/utils/stageActions.helper'
import { useErrorToast } from '../../renderer/utils/toast.helper'
import PageHeader from '../components/PageHeader.vue'
import TaskCard from '../components/TaskCard.vue'
import { useStoreTaskActions } from '../utils/storeTaskActions'
import { openQuickAdd } from '../utils/taskSheets'

/** Tableau Kanban, une colonne à la fois. Tout se lit dans les stores, sans copie locale. */
const { t } = useI18n()
const router = useRouter()
const boardStore = useBoardStore()
const stageStore = useStageStore()
const taskStore = useTaskStore()
const boardFilter = useBoardFilterStore()
const showError = useErrorToast()

const tabs = ref<HTMLElement | null>(null)
const track = ref<HTMLElement | null>(null)
const stageMenu = ref<InstanceType<typeof KanbanStageMenu> | null>(null)

const boardId = computed(() => boardStore.current?.id ?? null)
const stages = computed(() => (boardId.value === null ? [] : stageStore.getStagesOfBoard(boardId.value)))

// Cartes de chaque colonne, filtrées ou non, dans l'ordre du tableau
const lists = shallowReactive(new Map<number, Task[]>())
watch(
  () => [stages.value, taskStore.getAllTasks] as const,
  ([shown, tasks]) => {
    lists.clear()
    for (const stage of shown) lists.set(stage.id, [])
    for (const task of tasks) lists.get(task.stageId)?.push(task)
    for (const list of lists.values()) list.sort((a, b) => a.position - b.position || a.id - b.id)
  },
  { immediate: true, deep: 1 },
)
const visible = computed(
  () => new Map([...lists].map(([id, tasks]) => [id, tasks.filter((task) => boardFilter.matches(task))])),
)

const current = ref(0)
const currentStage = computed(() => stages.value[current.value])

/**
 * Affiche une colonne.
 * @param index Rang de la colonne
 * @param behavior Glissement animé, ou immédiat à l'ouverture
 */
function show(index: number, behavior: ScrollBehavior = 'smooth') {
  track.value?.scrollTo({ left: index * track.value.clientWidth, behavior })
}

/** Colonne la plus visible pendant le glissement. */
function onScroll() {
  const el = track.value
  if (el?.clientWidth) current.value = Math.round(el.scrollLeft / el.clientWidth)
}

watch(current, (index) => {
  const stage = stages.value[index]
  if (boardId.value !== null && stage) lastStage.set(boardId.value, stage.id)
  tabs.value?.children[index]?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' })
})

/** Reprend la dernière colonne vue du tableau, la première sinon. */
async function restoreStage() {
  await nextTick()
  const id = boardId.value === null ? undefined : lastStage.get(boardId.value)
  current.value = Math.max(
    0,
    stages.value.findIndex((stage) => stage.id === id),
  )
  show(current.value, 'instant')
}
watch(boardId, restoreStage)
// Colonne supprimée : la dernière restante est affichée
watch(
  () => stages.value.length,
  (count) => {
    if (current.value >= count) current.value = Math.max(0, count - 1)
  },
)
onMounted(restoreStage)

function clearFilter() {
  boardFilter.clear().catch(() => showError(t('board.filterNotSaved')))
}

const { undoArchive } = useStoreTaskActions()
const { renameStage, setStageColor, archiveStageTasks, deleteStage } = useStageActions({
  // Liste remplacée par le store lui-même à la suppression
  stages: computed({ get: () => stages.value, set: () => undefined }),
  board: { lists },
  isCollapsed: () => false,
  setStageCollapsed: () => undefined,
  undoArchive,
})

// Nom d'une colonne, nouvelle ou renommée
const naming = ref(false)
const namedStage = ref<Stage | null>(null)
const stageName = ref('')

function nameStage(stage: Stage | null) {
  namedStage.value = stage
  stageName.value = stage?.name ?? ''
  naming.value = true
}

async function saveStageName() {
  const name = stageName.value.trim()
  if (!name || boardId.value === null) return
  naming.value = false
  if (namedStage.value) {
    if (name !== namedStage.value.name) await renameStage(namedStage.value, name)
    return
  }
  try {
    await stageStore.saveStage(name, stages.value.length, boardId.value)
    await nextTick()
    show(stages.value.length - 1)
  } catch {
    showError(t('board.stageCreateFailed'), t('board.stageCreateFailedDetail'))
  }
}
</script>
