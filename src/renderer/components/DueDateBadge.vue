<template>
  <time
    v-if="badge"
    v-tooltip.top="infoTooltip(badge.name, tooltipDisabled)"
    :datetime="badge.day"
    :data-state="badge.state"
    :class="['due-badge', badge.state]"
    :aria-label="badge.name"
  >
    <i class="pi pi-hourglass" aria-hidden="true"></i><template v-if="!iconOnly">{{ badge.label }}</template>
  </time>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { parseDayKey } from '@core/shared/day.helper'
import { dueState } from '@core/shared/dueDate.helper'
import { shortDayLabel } from '../utils/date.helper'
import { fullDayLabel } from '../utils/dueDate.helper'
import { useNow } from '../utils/now.helper'
import { infoTooltip } from '../utils/tooltip.helper'

/**
 * Repère d'échéance d'une tâche, sur les cartes du tableau et du Planning, rien
 * sans échéance. Son sablier et son contour le distinguent de la date de début
 * (calendrier). À venir, du jour ou dépassée, l'état est dit par l'infobulle et le
 * nom accessible, la couleur ne fait que le renforcer. Le `data-testid` est posé
 * par le parent, propre à chaque usage.
 */
const props = withDefaults(
  defineProps<{
    dueDate?: string | null
    // Sablier seul, où la place manque (mois du Planning)
    iconOnly?: boolean
    // Infobulle désactivée (ex : pendant un glisser-déposer)
    tooltipDisabled?: boolean
  }>(),
  { dueDate: null, iconOnly: false, tooltipDisabled: false },
)

const { t } = useI18n()
const now = useNow()

// État affiché pour chaque place du jour par rapport à aujourd'hui
const STATES = { future: 'upcoming', today: 'today', past: 'overdue' } as const

const badge = computed(() => {
  if (!props.dueDate) return null
  const date = parseDayKey(props.dueDate)
  const state = STATES[dueState(props.dueDate, now.value)]
  return {
    day: props.dueDate,
    state,
    label: shortDayLabel(date, now.value),
    name: t(`task.dueDate.${state}`, { date: fullDayLabel(date) }),
  }
})
</script>

<style scoped>
@reference "tailwindcss";

.due-badge {
  @apply inline-flex shrink-0 items-center rounded px-1 whitespace-nowrap;
  gap: 3px;
  height: 18px;
  border: 1px solid currentColor;
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  color: var(--p-text-muted-color);
}

.due-badge .pi {
  font-size: 10px;
}

.due-badge.today {
  @apply font-semibold;
  color: var(--p-primary-color);
}

.due-badge.overdue {
  @apply font-semibold;
  color: var(--p-red-600);
}

.app-dark .due-badge.overdue {
  color: var(--p-red-400);
}
</style>
