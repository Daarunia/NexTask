<template>
  <section class="page" data-testid="search-page">
    <PageHeader back>
      <template #title>
        <IconField class="flex-1">
          <InputIcon class="pi pi-search" />
          <InputText
            v-model="boardFilter.query"
            type="search"
            enterkeyhint="search"
            autocomplete="off"
            spellcheck="false"
            class="w-full"
            data-testid="search-input"
            :placeholder="t('mobile.searchPlaceholder')"
            :aria-label="t('board.searchLabel')"
          />
        </IconField>
      </template>
    </PageHeader>

    <div class="page-scroll">
      <h2 class="sheet-label">{{ t('board.quickFilters') }}</h2>
      <div class="chip-row">
        <button
          v-for="status in TASK_STATUSES"
          :key="status"
          type="button"
          :class="['chip', { selected: boardFilter.statuses.includes(status) }]"
          :aria-pressed="boardFilter.statuses.includes(status)"
          :data-testid="`filter-${status}`"
          @click="
            boardFilter.statuses.includes(status) ? boardFilter.removeStatus(status) : boardFilter.addStatus(status)
          "
        >
          {{ t(`board.status.${status}`) }}
        </button>
        <button
          v-for="priority in PRIORITY_LEVELS"
          :key="priority"
          type="button"
          :class="['chip', { selected: boardFilter.priorities.includes(priority) }]"
          :aria-pressed="boardFilter.priorities.includes(priority)"
          @click="
            boardFilter.priorities.includes(priority)
              ? boardFilter.removePriority(priority)
              : boardFilter.addPriority(priority)
          "
        >
          <i :class="PRIORITY_ICONS[priority]" aria-hidden="true"></i>{{ t(`task.priority.level.${priority}`) }}
        </button>
      </div>

      <template v-if="tags.length">
        <h2 class="sheet-label">{{ t('board.searchTags') }}</h2>
        <div class="chip-row">
          <button
            v-for="tag in tags"
            :key="tag.id"
            type="button"
            :class="['chip', { selected: boardFilter.tagIds.includes(tag.id) }]"
            :aria-pressed="boardFilter.tagIds.includes(tag.id)"
            data-testid="filter-tag"
            @click="toggleTag(tag.id)"
          >
            <span class="chip-dot" :style="{ backgroundColor: getTagColorStyle(tag.color).swatch }"></span
            >{{ tag.name }}
          </button>
        </div>
      </template>

      <template v-if="savedFilters.length || boardFilter.isActive">
        <h2 class="sheet-label">{{ t('board.savedFilters.title') }}</h2>
        <div v-for="filter in savedFilters" :key="filter.id" class="list-row">
          <button
            type="button"
            class="list-row-main"
            data-testid="saved-filter"
            @click="save(boardFilter.apply(filter.criteria))"
          >
            <i class="pi pi-filter" aria-hidden="true"></i><span class="truncate">{{ filter.name }}</span>
          </button>
          <Button
            icon="pi pi-trash"
            text
            rounded
            severity="secondary"
            :aria-label="t('board.savedFilters.delete', { name: filter.name })"
            @click="askDelete($event, filter)"
          />
        </div>
        <SavedFilterForm v-if="savingFilter" :filter="null" @close="savingFilter = false" />
        <div v-else-if="boardFilter.isActive" class="flex flex-wrap gap-2">
          <Button
            :label="t('board.savedFilters.save')"
            icon="pi pi-bookmark"
            text
            data-testid="btn-save-filter"
            @click="savingFilter = true"
          />
          <Button
            :label="t('board.searchClear')"
            icon="pi pi-times"
            text
            severity="secondary"
            data-testid="btn-clear-filter"
            @click="save(boardFilter.clear())"
          />
        </div>
      </template>

      <template v-if="boardFilter.isActive">
        <div class="section-head">
          <h2 class="sheet-label flex-1">{{ t('board.searchTasks') }}</h2>
          <span class="muted" data-testid="search-count">{{
            t('mobile.results', { count: results.length }, results.length)
          }}</span>
        </div>
        <TaskCard v-for="task in results" :key="task.id" :task="task" showPlace />
        <p v-if="!results.length" class="muted-center">{{ t('board.filterNoMatch') }}</p>
      </template>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import Button from 'primevue/button'
import IconField from 'primevue/iconfield'
import InputIcon from 'primevue/inputicon'
import InputText from 'primevue/inputtext'
import { useI18n } from 'vue-i18n'
import { TASK_STATUSES } from '@core/shared/search.helper'
import { PRIORITY_LEVELS } from '@core/shared/task.constants'
import SavedFilterForm from '../../renderer/components/SavedFilterForm.vue'
import { PRIORITY_ICONS } from '../../renderer/constants/priority.constants'
import { getTagColorStyle } from '../../renderer/constants/tag.constants'
import { useBoardStore } from '../../renderer/stores/Board'
import { useBoardFilterStore } from '../../renderer/stores/BoardFilter'
import { useSavedFilterStore } from '../../renderer/stores/SavedFilter'
import { useStageStore } from '../../renderer/stores/Stage'
import { useTagStore } from '../../renderer/stores/Tag'
import { useTaskStore } from '../../renderer/stores/Task'
import type { SavedFilter } from '../../renderer/types/savedFilter.types'
import { useDangerConfirm } from '../../renderer/utils/confirm.helper'
import { getLogger } from '../../renderer/utils/logger'
import { stageRanks, taskRank } from '../../renderer/utils/planning.helper'
import { compareTagNames } from '../../renderer/utils/tag.helper'
import { useErrorToast } from '../../renderer/utils/toast.helper'
import PageHeader from '../components/PageHeader.vue'
import TaskCard from '../components/TaskCard.vue'

/** Recherche et filtres. Le filtre reste appliqué au tableau et au planning, comme sur ordinateur. */
const { t } = useI18n()
const boardFilter = useBoardFilterStore()
const savedFilterStore = useSavedFilterStore()
const tagStore = useTagStore()
const taskStore = useTaskStore()
const boardStore = useBoardStore()
const stageStore = useStageStore()
const showError = useErrorToast()
const confirmDanger = useDangerConfirm()

const savingFilter = ref(false)
const tags = computed(() => [...tagStore.getAllTags].sort(compareTagNames))
const savedFilters = computed(() => savedFilterStore.getAllSavedFilters)

// Tâches de tous les tableaux, dans leur ordre
const results = computed(() => {
  const ranks = stageRanks(boardStore.getAllBoards, stageStore.getAllStages)
  return taskStore.getAllTasks
    .filter((task) => boardFilter.matches(task))
    .sort((a, b) => taskRank(a, ranks) - taskRank(b, ranks))
})

/** Signale un filtre qui n'a pas pu être mémorisé, il reste appliqué. */
function save(saving: Promise<void>) {
  saving.catch(() => showError(t('board.filterNotSaved')))
}

function toggleTag(id: number) {
  save(boardFilter.tagIds.includes(id) ? boardFilter.removeTag(id) : boardFilter.addTag(id))
}

function askDelete(event: MouseEvent, filter: SavedFilter) {
  confirmDanger({
    target: event.currentTarget as HTMLElement,
    message: t('board.savedFilters.delete', { name: filter.name }),
    acceptLabel: t('common.delete'),
    accept: () =>
      void savedFilterStore.deleteSavedFilter(filter.id).catch(() => showError(t('board.savedFilters.deleteFailed'))),
  })
}

onMounted(() => {
  savedFilterStore
    .loadAllSavedFilters()
    .catch((error: unknown) => getLogger().error('Filtres enregistrés non chargés :', error))
})
</script>
