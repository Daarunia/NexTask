<template>
  <!-- Menu contextuel partagé (une seule instance, cible = selectedStage), à sous-menus (couleur) -->
  <TieredMenu ref="menu" :model="items" popup data-testid="stage-menu" />
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import TieredMenu from 'primevue/tieredmenu'
import type { Task } from '../../types/task.types'
import type { Stage } from '../../types/stage.types'
import type { TagColor } from '@core/shared/tag.constants'
import { TAG_COLOR_STYLES } from '../../constants/tag.constants'
import { hasPriority } from '../../utils/priority.helper'
import { useDangerConfirm } from '../../utils/confirm.helper'
import type { StageSort } from '../../utils/boardOrder.helper'

/**
 * Menu d'une colonne, ouvert par son bouton ⋮ : repli, couleur, renommage, tris,
 * archivage de ses tâches et suppression. L'archivage, et la suppression d'une
 * colonne qui a des tâches, sont confirmés dans une bulle ancrée sur ce bouton ;
 * le tableau ne reçoit que les choix confirmés.
 */
const props = defineProps<{
  lists: Map<number, Task[]> // cartes complètes de chaque colonne, filtrées comprises
  compact?: boolean // app Android, une colonne par écran : ajout à la place du repli et des tris
}>()

const emit = defineEmits<{
  collapse: [stage: Stage]
  add: []
  color: [stage: Stage, color: TagColor | null]
  rename: [stage: Stage]
  sort: [stage: Stage, kind: StageSort]
  'archive-tasks': [stage: Stage]
  delete: [stage: Stage]
}>()

const { t } = useI18n()
const confirmDanger = useDangerConfirm()

const menu = ref()
const selectedStage = ref<Stage | null>(null)
const trigger = ref<HTMLElement | null>(null) // bouton ⋮ du menu ouvert, cible de la confirmation

/** Cartes de la colonne du menu. */
const selectedTasks = computed(() => props.lists.get(selectedStage.value?.id ?? -1) ?? [])

/**
 * Lance une action sur la colonne du menu, après la fermeture du menu, qui
 * rendrait sinon le focus à son bouton.
 * @param action Action sur la colonne
 */
function later(action: (stage: Stage) => void) {
  return () =>
    setTimeout(() => {
      if (selectedStage.value) action(selectedStage.value)
    })
}

/**
 * Lance une action sur la colonne du menu, tout de suite.
 * @param action Action sur la colonne
 */
function now(action: (stage: Stage) => void) {
  return () => {
    if (selectedStage.value) action(selectedStage.value)
  }
}

// Tris de la colonne, absents de l'app Android
const sortItems = computed(() => [
  {
    label: t('board.sortByStartDate'),
    icon: 'pi pi-sort-amount-down-alt',
    command: later((stage) => emit('sort', stage, 'startDate')),
    // Aucune date à trier
    disabled: !selectedTasks.value.some((task) => task.startDate),
  },
  {
    label: t('board.sortByDueDate'),
    icon: 'pi pi-hourglass',
    command: later((stage) => emit('sort', stage, 'dueDate')),
    // Aucune échéance à trier
    disabled: !selectedTasks.value.some((task) => task.dueDate),
  },
  {
    label: t('board.sortByPriority'),
    icon: 'pi pi-flag',
    command: later((stage) => emit('sort', stage, 'priority')),
    // Aucune priorité à trier
    disabled: !selectedTasks.value.some(hasPriority),
  },
])

// Calculé pour suivre la langue de l'interface
const items = computed(() => [
  props.compact
    ? { label: t('board.addStage'), icon: 'pi pi-plus', command: later(() => emit('add')) }
    : {
        label: t('board.collapseStage'),
        icon: 'pi pi-chevron-left',
        command: now((stage) => emit('collapse', stage)),
      },
  {
    label: t('board.stageColor'),
    icon: 'pi pi-palette',
    items: [
      {
        label: t('board.noColor'),
        icon: 'pi pi-ban',
        class: selectedStage.value?.color ? undefined : 'menu-option-current',
        command: now((stage) => emit('color', stage, null)),
      },
      ...TAG_COLOR_STYLES.map((color) => ({
        label: t(`tagColors.${color.name}`),
        icon: 'pi pi-circle-fill',
        class: ['menu-swatch-option', { 'menu-option-current': selectedStage.value?.color === color.name }],
        style: { '--swatch': color.swatch },
        command: now((stage) => emit('color', stage, color.name)),
      })),
    ],
  },
  {
    label: t('board.renameStage'),
    icon: 'pi pi-pencil',
    command: later((stage) => emit('rename', stage)),
  },
  ...(props.compact ? [] : sortItems.value),
  {
    label: t('board.archiveStageTasks'),
    icon: 'pi pi-box',
    command: later(askArchiveTasks),
    // Colonne vide, rien à archiver
    disabled: !selectedTasks.value.length,
  },
  {
    label: t('common.delete'),
    icon: 'pi pi-trash',
    command: later(askDelete),
    class: 'text-primary',
  },
])

/**
 * Choix de « Supprimer ». Une colonne qui contient des tâches (filtrées
 * comprises) n'est supprimée qu'après confirmation, puisque ses tâches seront archivées.
 * @param stage Colonne du menu
 */
function askDelete(stage: Stage) {
  const count = props.lists.get(stage.id)?.length ?? 0
  if (count === 0) {
    emit('delete', stage)
    return
  }

  confirmDanger({
    target: trigger.value ?? undefined,
    message: t('board.stageDeleteConfirm', { name: stage.name, count }, count),
    acceptLabel: t('common.delete'),
    accept: () => emit('delete', stage),
  })
}

/**
 * Archivage de toutes les tâches de la colonne, filtrées comprises, après confirmation.
 * @param stage Colonne du menu
 */
function askArchiveTasks(stage: Stage) {
  const count = props.lists.get(stage.id)?.length ?? 0
  if (count === 0) return

  confirmDanger({
    target: trigger.value ?? undefined,
    message: t('board.archiveStageTasksConfirm', { name: stage.name, count }, count),
    acceptLabel: t('common.archive'),
    accept: () => emit('archive-tasks', stage),
  })
}

/**
 * Ouvre ou ferme le menu d'une colonne, sous son bouton ⋮.
 * @param event Clic sur le bouton
 * @param stage Colonne du bouton
 */
function toggle(event: Event, stage: Stage) {
  selectedStage.value = stage
  trigger.value = event.currentTarget as HTMLElement
  menu.value.toggle(event)
}

defineExpose({ toggle })
</script>
