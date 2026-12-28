import { expect } from '@playwright/test'
import type { APIRequestContext, APIResponse } from '@playwright/test'
import type { FilterCriteria } from '@core/shared/savedFilter.helper'
import { API } from './api.helper'

/** Appels API partagés par les tests E2E des filtres enregistrés. */

export interface SavedFilter {
  id: number
  name: string
  position: number
  criteria: FilterCriteria
}

/**
 * Critères vides, complétés par ceux du test.
 * @param changes Critères du test
 */
export function criteria(changes: Partial<FilterCriteria> = {}): FilterCriteria {
  return { query: '', tagIds: [], statuses: [], priorities: [], ...changes }
}

/**
 * Envoie un POST /saved-filters, sans contrôler la réponse.
 * @param request Contexte de requête Playwright
 * @param data Corps envoyé
 */
export function postSavedFilter(request: APIRequestContext, data: unknown): Promise<APIResponse> {
  return request.post(`${API}/saved-filters`, { data })
}

/**
 * Enregistre un filtre et le renvoie.
 * @param request Contexte de requête Playwright
 * @param name Nom du filtre
 * @param changes Critères du filtre
 */
export async function createSavedFilter(
  request: APIRequestContext,
  name: string,
  changes: Partial<FilterCriteria>,
): Promise<SavedFilter> {
  const res = await postSavedFilter(request, { name, criteria: criteria(changes) })
  expect(res.status(), await res.text()).toBe(201)
  return (await res.json()) as SavedFilter
}

/** Liste des filtres via GET /saved-filters, dans leur ordre. */
export async function getSavedFilters(request: APIRequestContext): Promise<SavedFilter[]> {
  const res = await request.get(`${API}/saved-filters`)
  expect(res.ok()).toBeTruthy()
  return (await res.json()) as SavedFilter[]
}
