<template>
  <section class="page" data-testid="planning-page">
    <PageHeader :title="title">
      <Button
        icon="pi pi-chevron-left"
        text
        rounded
        severity="secondary"
        data-testid="planning-previous"
        :aria-label="t('planning.nav.previous')"
        @click="selected = shiftPeriod(selected, scale, -1)"
      />
      <Button
        :label="t('planning.nav.today')"
        text
        size="small"
        data-testid="planning-today"
        @click="selected = new Date()"
      />
      <Button
        icon="pi pi-chevron-right"
        text
        rounded
        severity="secondary"
        data-testid="planning-next"
        :aria-label="t('planning.nav.next')"
        @click="selected = shiftPeriod(selected, scale, 1)"
      />
    </PageHeader>

    <div class="page-scroll">
      <SelectButton
        v-model="scale"
        :options="scales"
        optionLabel="label"
        optionValue="value"
        :allowEmpty="false"
        fluid
        :aria-label="t('planning.scale.label')"
        data-testid="planning-scale"
      />

      <div v-if="boards.length > 1" class="chip-row" role="group" :aria-label="t('planning.boards.label')">
        <button
          v-for="board in boards"
          :key="board.id"
          type="button"
          :class="['chip', { selected: planning.boardIds.includes(board.id) }]"
          :aria-pressed="planning.boardIds.includes(board.id)"
          @click="planning.toggleOnlyBoard(board.id)"
        >
          <BoardDot :color="board.color" />{{ board.name }}
        </button>
      </div>

      <div class="calendar-grid" data-testid="planning-grid">
        <span v-for="day in days.slice(0, 7)" :key="day.getDay()" class="calendar-weekday" aria-hidden="true">
          {{ weekday.format(day) }}
        </span>
        <button
          v-for="day in days"
          :key="dayKey(day)"
          type="button"
          :class="[
            'calendar-day',
            { outside: scale === 'month' && day.getMonth() !== selected.getMonth() },
            { today: dayOffset(day, now) === 0, selected: dayKey(day) === selectedKey },
          ]"
          :aria-label="fullDayLabel(day)"
          :aria-pressed="dayKey(day) === selectedKey"
          :data-day="dayKey(day)"
          @click="selected = day"
        >
          <span class="calendar-number">{{ day.getDate() }}</span>
          <span class="calendar-dots">
            <span
              v-for="task in (byDay.get(dayKey(day)) ?? []).slice(0, 3)"
              :key="task.id"
              :style="dotStyle(task)"
            ></span>
          </span>
        </button>
      </div>

      <div class="section-head">
        <h2 class="section-title flex-1" data-testid="planning-day">
          {{ showUnscheduled ? t('planning.panel.title') : dayTitle }}
        </h2>
        <Button
          :label="showUnscheduled ? dayTitle : t('mobile.toSchedule', { count: unscheduled.length })"
          :icon="showUnscheduled ? 'pi pi-calendar' : 'pi pi-list-check'"
          text
          size="small"
          data-testid="planning-unscheduled"
          @click="showUnscheduled = !showUnscheduled"
        />
      </div>

      <TaskCard v-for="task in shownTasks" :key="task.id" :task="task" showPlace />
      <p v-if="!shownTasks.length" class="muted-center">
        {{ showUnscheduled ? t('planning.panel.unscheduledEmpty') : t('mobile.emptyDay') }}
      </p>

      <template v-if="overdue.length && !showUnscheduled">
        <h2 class="sheet-label">{{ t('planning.panel.overdue') }}</h2>
        <TaskCard v-for="task in overdue" :key="task.id" :task="task" showPlace />
      </template>
    </div>

    <Button
      icon="pi pi-plus"
      class="fab"
      data-testid="fab"
      :aria-label="t('planning.addOnDay', { date: dayTitle })"
      @click="openQuickAdd(showUnscheduled ? {} : { startDate: dayStartDate(selected, new Date()) })"
    />
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import Button from 'primevue/button'
import SelectButton from 'primevue/selectbutton'
import { useI18n } from 'vue-i18n'
import { dayKey, dayOffset, dayStartDate } from '@core/shared/day.helper'
import BoardDot from '../../renderer/components/BoardDot.vue'
import { getTagColorStyle } from '../../renderer/constants/tag.constants'
import { intlLocale } from '../../renderer/i18n'
import { useBoardStore } from '../../renderer/stores/Board'
import { useBoardFilterStore } from '../../renderer/stores/BoardFilter'
import { usePlanningStore } from '../../renderer/stores/Planning'
import { useSettingsStore } from '../../renderer/stores/Settings'
import { useStageStore } from '../../renderer/stores/Stage'
import { useTagStore } from '../../renderer/stores/Tag'
import { useTaskStore } from '../../renderer/stores/Task'
import type { Task } from '../../renderer/types/task.types'
import { capitalize, sortByStartDate } from '../../renderer/utils/date.helper'
import { fullDayLabel } from '../../renderer/utils/dueDate.helper'
import { useNow } from '../../renderer/utils/now.helper'
import { overdueBeforeRange, stageRanks, tasksOfBoards, unscheduledTasks } from '../../renderer/utils/planning.helper'
import { useErrorToast } from '../../renderer/utils/toast.helper'
import PageHeader from '../components/PageHeader.vue'
import TaskCard from '../components/TaskCard.vue'
import { calendarDays, type CalendarScale, shiftPeriod } from '../utils/calendar'
import { openQuickAdd } from '../utils/taskSheets'

/** Planning : calendrier du mois ou de la semaine, et tâches du jour choisi, échéances comprises. */
const { t } = useI18n()
const settings = useSettingsStore()
const planning = usePlanningStore()
const boardStore = useBoardStore()
const stageStore = useStageStore()
const taskStore = useTaskStore()
const tagStore = useTagStore()
const boardFilter = useBoardFilterStore()
const showError = useErrorToast()
const now = useNow()

const showUnscheduled = ref(false)
// Jour choisi, gardé dans le store pour le retour sur l'écran
const selected = computed({
  get: () => planning.anchor ?? now.value,
  set: (day: Date) => {
    planning.anchor = day
    showUnscheduled.value = false
  },
})
const selectedKey = computed(() => dayKey(selected.value))

const scale = computed<CalendarScale>({
  get: () => settings.planningScale,
  set: (value) => {
    settings.set('planningScale', value).catch(() => showError(t('planning.viewNotSaved')))
  },
})
const scales = computed(() => [
  { label: t('planning.scale.month'), value: 'month' },
  { label: t('planning.scale.week'), value: 'week' },
])

const boards = computed(() => boardStore.getAllBoards)
watch(boards, () => planning.pruneDeletedBoards())

const days = computed(() => calendarDays(selected.value, scale.value))
const weekday = computed(() => new Intl.DateTimeFormat(intlLocale(), { weekday: 'short' }))
const title = computed(() =>
  capitalize(new Intl.DateTimeFormat(intlLocale(), { month: 'long', year: 'numeric' }).format(selected.value)),
)
const dayTitle = computed(() =>
  capitalize(
    new Intl.DateTimeFormat(intlLocale(), { weekday: 'long', day: 'numeric', month: 'long' }).format(selected.value),
  ),
)

const tasks = computed(() =>
  tasksOfBoards(taskStore.getAllTasks, planning.boardIds, stageStore.getAllStages).filter((task) =>
    boardFilter.matches(task),
  ),
)

// Tâches par jour : celui de leur début, et celui de leur échéance
const byDay = computed(() => {
  const result = new Map<string, Task[]>()
  for (const task of sortByStartDate(tasks.value)) {
    const keys = new Set([
      ...(task.startDate ? [dayKey(new Date(task.startDate))] : []),
      ...(task.dueDate ? [task.dueDate] : []),
    ])
    for (const key of keys) result.set(key, [...(result.get(key) ?? []), task])
  }
  return result
})

const unscheduled = computed(() =>
  unscheduledTasks(tasks.value, stageRanks(boardStore.getAllBoards, stageStore.getAllStages)),
)
const overdue = computed(() => overdueBeforeRange(tasks.value, days.value[0], now.value))
const shownTasks = computed(() =>
  showUnscheduled.value ? unscheduled.value : (byDay.value.get(selectedKey.value) ?? []),
)

/** Point d'une tâche, à la couleur de son premier tag. */
function dotStyle(task: Task) {
  const tag = task.tags?.[0] && tagStore.getTagById(task.tags[0].id)
  return { backgroundColor: tag ? getTagColorStyle(tag.color).swatch : 'var(--p-primary-color)' }
}
</script>
