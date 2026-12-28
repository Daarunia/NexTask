import type { FilterCriteria } from '@core/shared/savedFilter.helper'

/**
 * Entité 'Filtre enregistré', filtre du tableau nommé, commun à tous les tableaux
 */
export interface SavedFilter {
  id: number
  name: string
  position: number
  criteria: FilterCriteria
}
