<template>
  <BottomSheet visible :title="t('task.dialog.newTask')" testId="quick-add-sheet" hideTitle @close="$emit('close')">
    <form class="flex flex-col gap-3" @submit.prevent="submit">
      <input
        ref="input"
        v-model="text"
        data-testid="quick-add-title"
        class="quick-add-input"
        enterkeyhint="done"
        autocomplete="off"
        :placeholder="t('quickAdd.placeholder')"
        :aria-label="t('quickAdd.titleLabel')"
      />

      <!-- Éléments reconnus dans la saisie -->
      <div
        v-if="detected.length"
        class="chip-row"
        data-testid="quick-add-detected"
        :aria-label="t('quickAdd.detections')"
      >
        <span v-for="label in detected" :key="label" class="chip selected">{{ label }}</span>
      </div>

      <div class="chip-row">
        <button
          v-for="choice in choices"
          :key="choice.id"
          type="button"
          :class="['chip', { selected: choice.active }]"
          :aria-expanded="expanded === choice.id"
          :data-testid="`quick-add-${choice.id}`"
          @click="expanded = expanded === choice.id ? null : choice.id"
        >
          <i :class="['pi', choice.icon]" aria-hidden="true"></i>{{ choice.label }}
        </button>
      </div>

      <!-- Choix déplié -->
      <div v-if="options.length" class="chip-row sheet-options" data-testid="quick-add-options">
        <button
          v-for="option in options"
          :key="option.key"
          type="button"
          :class="['chip', { selected: option.selected }]"
          :aria-pressed="option.selected"
          @click="option.pick"
        >
          <span v-if="option.swatch" class="chip-dot" :style="{ backgroundColor: option.swatch }"></span>
          {{ option.label }}
        </button>
      </div>

      <p v-if="error" role="alert" class="sheet-error" data-testid="quick-add-error">{{ error }}</p>

      <div class="flex gap-2">
        <Button
          type="button"
          :label="t('mobile.moreDetails')"
          severity="secondary"
          outlined
          data-testid="quick-add-details"
          :disabled="stageId === null"
          @click="details"
        />
        <Button
          type="submit"
          class="flex-1"
          :label="t('mobile.add')"
          data-testid="quick-add-submit"
          :loading="saving"
          :disabled="!text.trim()"
        />
      </div>
    </form>
  </BottomSheet>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import Button from 'primevue/button'
import { useI18n } from 'vue-i18n'
import { getTagColorStyle } from '../../renderer/constants/tag.constants'
import { currentLocale } from '../../renderer/i18n'
import { useBoardStore } from '../../renderer/stores/Board'
import { useChecklistTemplateStore } from '../../renderer/stores/ChecklistTemplate'
import { useStageStore } from '../../renderer/stores/Stage'
import { useTagStore } from '../../renderer/stores/Tag'
import { useTaskStore } from '../../renderer/stores/Task'
import { httpStatus } from '../../renderer/utils/api.helper'
import { type QuickDay, quickStartDate, shortDateLabel } from '../../renderer/utils/date.helper'
import { getLogger } from '../../renderer/utils/logger'
import { parseQuickAdd } from '../../renderer/utils/quickAddParser.helper'
import { describeRecurrenceInput } from '../../renderer/utils/recurrence.helper'
import { compareTagNames } from '../../renderer/utils/tag.helper'
import type { NewTaskDraft, TaskFormDraft } from '../utils/taskSheets'
import BottomSheet from './BottomSheet.vue'

/**
 * Ajout d'une tâche. Date, répétition et tags se saisissent dans le titre, comme
 * dans l'ajout rapide desktop, ou se choisissent ; un choix l'emporte sur la saisie.
 */
const props = defineProps<{ draft: NewTaskDraft }>()
const emit = defineEmits<{ close: []; details: [draft: TaskFormDraft] }>()

const QUICK_DAYS: QuickDay[] = ['today', 'tomorrow', 'nextMonday']

const { t } = useI18n()
const boardStore = useBoardStore()
const stageStore = useStageStore()
const tagStore = useTagStore()
const taskStore = useTaskStore()
const templateStore = useChecklistTemplateStore()

const input = ref<HTMLInputElement | null>(null)
const text = ref('')
const error = ref('')
const saving = ref(false)
const expanded = ref<string | null>(null)
const pickedDate = ref<Date | null>(props.draft.startDate ?? null)
const pickedTags = ref<string[]>([])
const templateId = ref<number | null>(null)

const stages = computed(() => (boardStore.current ? stageStore.getStagesOfBoard(boardStore.current.id) : []))
const stageId = ref<number | null>(props.draft.stageId ?? stages.value[0]?.id ?? null)

const entry = computed(() =>
  parseQuickAdd(text.value, {
    locale: currentLocale(),
    now: new Date(),
    tagNames: tagStore.getAllTags.map((tag) => tag.name),
    dismissed: new Set(),
  }),
)
const startDate = computed(() => pickedDate.value ?? entry.value.startDate ?? null)
const tags = computed(() => [...new Set([...pickedTags.value, ...entry.value.tags])])

const detected = computed(() => {
  const { recurrence } = entry.value
  return [
    ...(!pickedDate.value && startDate.value ? [shortDateLabel(startDate.value, new Date())] : []),
    ...(recurrence && startDate.value ? [describeRecurrenceInput(recurrence, startDate.value)] : []),
    ...entry.value.tags.filter((name) => !pickedTags.value.includes(name)).map((name) => `#${name}`),
  ]
})

const templates = computed(() => templateStore.getAllTemplates.filter((template) => template.items.length))

const choices = computed(() => {
  const template = templates.value.find(({ id }) => id === templateId.value)
  return [
    {
      id: 'stage',
      icon: 'pi-th-large',
      label: stageStore.getAllStages.find(({ id }) => id === stageId.value)?.name ?? t('quickAdd.stageLabel'),
      active: false,
    },
    {
      id: 'date',
      icon: 'pi-calendar',
      label: pickedDate.value ? shortDateLabel(pickedDate.value, new Date()) : t('board.cardMenu.startDate'),
      active: pickedDate.value !== null,
    },
    {
      id: 'tags',
      icon: 'pi-tag',
      label: pickedTags.value.join(', ') || t('board.cardMenu.tags'),
      active: pickedTags.value.length > 0,
    },
    ...(templates.value.length
      ? [{ id: 'template', icon: 'pi-list-check', label: template?.name ?? t('mobile.template'), active: !!template }]
      : []),
  ]
})

interface Option {
  key: string | number
  label: string
  selected: boolean
  swatch?: string
  pick: () => void
}

const options = computed<Option[]>(() => {
  switch (expanded.value) {
    case 'stage':
      return stages.value.map(({ id, name }) => ({
        key: id,
        label: name,
        selected: id === stageId.value,
        pick: () => close(() => (stageId.value = id)),
      }))
    case 'date':
      return [
        ...QUICK_DAYS.map((day) => ({
          key: day,
          label: t(`board.cardMenu.${day}`),
          selected: false,
          pick: () => close(() => (pickedDate.value = quickStartDate(day, null, new Date()))),
        })),
        ...(pickedDate.value
          ? [
              {
                key: 'clear',
                label: t('board.cardMenu.clearDate'),
                selected: false,
                pick: () => close(() => (pickedDate.value = null)),
              },
            ]
          : []),
      ]
    case 'tags':
      return [...tagStore.getAllTags].sort(compareTagNames).map(({ id, name, color }) => ({
        key: id,
        label: name,
        selected: pickedTags.value.includes(name),
        swatch: getTagColorStyle(color).swatch,
        pick: () => {
          pickedTags.value = pickedTags.value.includes(name)
            ? pickedTags.value.filter((picked) => picked !== name)
            : [...pickedTags.value, name]
        },
      }))
    case 'template':
      return templates.value.map(({ id, name }) => ({
        key: id,
        label: name,
        selected: id === templateId.value,
        pick: () => close(() => (templateId.value = templateId.value === id ? null : id)),
      }))
    default:
      return []
  }
})

/** Applique un choix unique et referme la liste. */
function close(pick: () => void) {
  pick()
  expanded.value = null
}

watch(text, () => (error.value = ''))

/** Passe au formulaire complet, la saisie reprise. */
function details() {
  if (stageId.value === null) return
  emit('details', {
    title: entry.value.title,
    stageId: stageId.value,
    startDate: startDate.value,
    tags: tags.value,
  })
}

/** Ajoute la tâche. En cas d'échec, la saisie est gardée. */
async function submit() {
  if (saving.value || !text.value.trim()) return
  if (!entry.value.title) {
    error.value = t('quickAdd.titleMissing')
    return
  }
  saving.value = true
  const newTags = tags.value.some((name) => !tagStore.getAllTags.some((tag) => tag.name === name))
  try {
    const task = await taskStore.quickAddTask(
      entry.value.title,
      {
        stageId: stageId.value ?? undefined,
        boardId: boardStore.current?.id,
        checklistTemplateId: templateId.value ?? undefined,
      },
      {
        startDate: startDate.value ?? undefined,
        tags: tags.value,
        recurrence: entry.value.recurrence ?? undefined,
      },
    )
    if (newTags) await tagStore.loadAllTags(true).catch((err: unknown) => getLogger().error('Tags non relus :', err))
    else
      tagStore.adjustTaskCounts(
        (task.tags ?? []).map((tag) => tag.id),
        [],
      )
    emit('close')
  } catch (err) {
    error.value = httpStatus(err) === 409 ? t('quickAdd.noStage') : t('mobile.addFailed')
    saving.value = false
  }
}

onMounted(() => {
  void nextTick(() => input.value?.focus())
  templateStore
    .loadAllTemplates()
    .catch((err: unknown) => getLogger().error('Modèles de checklist non chargés, choix masqué :', err))
})
</script>
