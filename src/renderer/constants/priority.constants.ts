import type { TaskPriority } from '@core/shared/task.constants'

/**
 * Icône de chaque priorité, dans le dialogue de tâche, le menu et le repère des
 * cartes, et les filtres. Sa forme suffit à lire le niveau, sans la couleur.
 */
export const PRIORITY_ICONS: Record<TaskPriority, string> = {
  none: 'pi pi-ban',
  low: 'pi pi-angle-down',
  medium: 'pi pi-equals',
  high: 'pi pi-angle-double-up',
}
