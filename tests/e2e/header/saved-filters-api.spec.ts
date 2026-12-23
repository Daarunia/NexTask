import { test, expect } from '../../fixtures/test'
import { API } from '../../helpers/api.helper'
import { createTaskViaApi, getTags } from '../../helpers/tag.helper'
import { createSavedFilter, criteria, getSavedFilters, postSavedFilter } from '../../helpers/savedFilter.helper'
import { SAVED_FILTER_NAME_MAX_LENGTH, SAVED_FILTER_QUERY_MAX_LENGTH } from '@core/shared/savedFilter.constants'

/**
 * Tests E2E de l'API des filtres enregistrés (`/saved-filters`) : validation,
 * unicité du nom, tag supprimé, export et import. L'interface est couverte par
 * saved-filters.spec.ts.
 *
 * Isolation, la base est remise à zéro avant chaque test (fixture `cleanState`).
 */

// API pure : pas de rechargement de la page après le reset
test.use({ ui: false })

const UNKNOWN_ID = 999999

test('crée, liste, met à jour et supprime un filtre', async ({ page }) => {
  await createTaskViaApi(page.request, 'Taguée', ['travail'])
  const [tag] = await getTags(page.request)

  const first = await createSavedFilter(page.request, '  En retard + travail ', {
    query: ' devis ',
    tagIds: [tag.id, tag.id],
    statuses: ['overdue'],
    priorities: ['high'],
  })
  expect(first).toMatchObject({
    name: 'En retard + travail',
    position: 0,
    criteria: { query: 'devis', tagIds: [tag.id], statuses: ['overdue'], priorities: ['high'] },
  })
  const second = await createSavedFilter(page.request, 'Aujourd’hui', { statuses: ['today'] })
  expect(second.position).toBe(1)
  expect((await getSavedFilters(page.request)).map((filter) => filter.id)).toEqual([first.id, second.id])

  // Renommage seul, casse de son propre nom comprise, les critères restent
  const renamed = await page.request.patch(`${API}/saved-filters/${first.id}`, {
    data: { name: 'EN RETARD + travail' },
  })
  expect(renamed.ok(), await renamed.text()).toBeTruthy()
  expect(await renamed.json()).toEqual({ ...first, name: 'EN RETARD + travail' })

  // Critères remplacés en entier, tags compris
  const updated = await page.request.patch(`${API}/saved-filters/${first.id}`, {
    data: { criteria: criteria({ statuses: ['checklist'] }) },
  })
  expect(updated.ok(), await updated.text()).toBeTruthy()
  expect((await updated.json()).criteria).toEqual(criteria({ statuses: ['checklist'] }))

  expect((await page.request.delete(`${API}/saved-filters/${first.id}`)).ok()).toBeTruthy()
  expect((await getSavedFilters(page.request)).map((filter) => filter.id)).toEqual([second.id])
})

test('refuse un corps invalide (400)', async ({ page }) => {
  const valid = criteria({ statuses: ['overdue'] })
  const bodies = [
    { criteria: valid },
    { name: '   ', criteria: valid },
    { name: 'x'.repeat(SAVED_FILTER_NAME_MAX_LENGTH + 1), criteria: valid },
    { name: 'Sans critères' },
    { name: 'Incomplet', criteria: { query: 'a' } },
    { name: 'Vide', criteria: criteria() },
    { name: 'Blancs', criteria: criteria({ query: '   ' }) },
    { name: 'Long', criteria: criteria({ query: 'x'.repeat(SAVED_FILTER_QUERY_MAX_LENGTH + 1) }) },
    { name: 'État inconnu', criteria: { ...valid, statuses: ['demain'] } },
    { name: 'Priorité none', criteria: { ...valid, priorities: ['none'] } },
    { name: 'Tag inconnu', criteria: { ...valid, tagIds: [UNKNOWN_ID] } },
  ]
  for (const body of bodies) {
    expect((await postSavedFilter(page.request, body)).status(), JSON.stringify(body)).toBe(400)
  }
  expect(await getSavedFilters(page.request)).toEqual([])

  const filter = await createSavedFilter(page.request, 'Valide', { statuses: ['overdue'] })
  for (const data of [{}, { criteria: criteria() }, { criteria: criteria({ tagIds: [UNKNOWN_ID] }) }]) {
    const res = await page.request.patch(`${API}/saved-filters/${filter.id}`, { data })
    expect(res.status(), JSON.stringify(data)).toBe(400)
  }
  expect(await getSavedFilters(page.request)).toEqual([filter])
})

test('refuse un nom déjà pris sans tenir compte de la casse (409), et un id inconnu (404)', async ({ page }) => {
  await createSavedFilter(page.request, 'Travail', { statuses: ['overdue'] })
  const other = await createSavedFilter(page.request, 'Maison', { statuses: ['today'] })

  const created = await postSavedFilter(page.request, { name: ' TRAVAIL ', criteria: criteria({ query: 'a' }) })
  expect(created.status()).toBe(409)
  const renamed = await page.request.patch(`${API}/saved-filters/${other.id}`, { data: { name: 'travail' } })
  expect(renamed.status()).toBe(409)

  const url = `${API}/saved-filters/${UNKNOWN_ID}`
  expect((await page.request.patch(url, { data: { name: 'Autre' } })).status()).toBe(404)
  expect((await page.request.delete(url)).status()).toBe(404)
})

test('un tag supprimé sort des filtres', async ({ page }) => {
  await createTaskViaApi(page.request, 'Taguée', ['travail'])
  const [tag] = await getTags(page.request)
  await createSavedFilter(page.request, 'Travail', { tagIds: [tag.id] })

  expect((await page.request.delete(`${API}/tags/${tag.id}`)).ok()).toBeTruthy()

  expect((await getSavedFilters(page.request))[0]).toMatchObject({ name: 'Travail', criteria: criteria() })
})

test('exporte puis réimporte les filtres, un export antérieur n’en laisse aucun', async ({ page }) => {
  await createTaskViaApi(page.request, 'Taguée', ['travail'])
  const [tag] = await getTags(page.request)
  const filter = await createSavedFilter(page.request, 'Travail', { tagIds: [tag.id], priorities: ['low'] })

  const exported = await (await page.request.get(`${API}/data/export`)).json()
  expect(exported.savedFilters).toEqual([{ name: 'Travail', position: 0, criteria: filter.criteria }])

  await createSavedFilter(page.request, 'Intrus', { query: 'a' })
  const imported = await page.request.post(`${API}/data/import`, { data: exported })
  expect(imported.ok(), await imported.text()).toBeTruthy()
  expect(await imported.json()).toMatchObject({ warnings: [] })
  const restored = await getSavedFilters(page.request)
  expect(restored.map(({ name, criteria: kept }) => ({ name, criteria: kept }))).toEqual([
    { name: 'Travail', criteria: filter.criteria },
  ])

  // Clé absente d'un export antérieur aux filtres enregistrés
  const older = { ...exported }
  delete older.savedFilters
  const res = await page.request.post(`${API}/data/import`, { data: older })
  expect(res.ok(), await res.text()).toBeTruthy()
  expect(await getSavedFilters(page.request)).toEqual([])
})
