<template>
  <i
    v-if="priority !== 'none'"
    v-tooltip.top="infoTooltip(label, tooltipDisabled)"
    role="img"
    :class="[PRIORITY_ICONS[priority], 'priority-badge', priority]"
    :data-priority="priority"
    :aria-label="label"
  ></i>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { TaskPriority } from '@core/shared/task.constants'
import { PRIORITY_ICONS } from '../constants/priority.constants'
import { infoTooltip } from '../utils/tooltip.helper'

/**
 * Repère de priorité d'une tâche, sur les cartes du tableau et du Planning, rien
 * sans priorité. Chaque niveau a sa propre icône, la couleur ne fait que la
 * renforcer. Le libellé sert d'infobulle et de nom accessible. Le `data-testid`
 * est posé par le parent, propre à chaque usage.
 */
const props = withDefaults(
  defineProps<{
    priority?: TaskPriority
    // Infobulle désactivée (ex : pendant un glisser-déposer)
    tooltipDisabled?: boolean
  }>(),
  { priority: 'none', tooltipDisabled: false },
)

const { t } = useI18n()

const label = computed(() => (props.priority === 'none' ? '' : t(`task.priority.level.${props.priority}`)))
</script>

<style scoped>
@reference "tailwindcss";

.priority-badge {
  @apply shrink-0;
  font-size: 12px;
  color: var(--p-text-muted-color);
}

.priority-badge.medium {
  color: var(--p-orange-600);
}

.priority-badge.high {
  color: var(--p-red-600);
}

.app-dark .priority-badge.medium {
  color: var(--p-orange-400);
}

.app-dark .priority-badge.high {
  color: var(--p-red-400);
}
</style>
