import { test, expect } from '../../fixtures/test'
import { API } from '../../helpers/api.helper'
import { createTaskViaApi } from '../../helpers/tag.helper'
import { createNoteViaApi, getNote, listNotes, mentionOf, setTaskDescription } from '../../helpers/note.helper'
import { NOTE_TITLE_MAX_LENGTH } from '@core/shared/note.constants'

/**
 * Tests E2E de l'API des notes (routes /notes) : création, modification,
 * suppression, validation, ordre de la liste, mentions comptées et
 * rétroliens (tâches archivées comprises, autres notes), export et import
 * avec les ids gardés.
 *
 * Isolation : base remise à zéro avant chaque test (fixture `cleanState`),
 * notes comprises.
 */

test.describe('API des notes', () => {
  test('crée, modifie, épingle et supprime une note', async ({ page }) => {
    const created = await createNoteViaApi(page.request, '  Recette  ', { content: '# Étapes' })
    expect(created).toMatchObject({ title: 'Recette', content: '# Étapes', isPinned: false, mentionCount: 0 })

    const res = await page.request.patch(`${API}/notes/${created.id}`, {
      data: { title: ' Recette release ', isPinned: true },
    })
    expect(res.ok()).toBe(true)
    expect(await res.json()).toMatchObject({
      id: created.id,
      title: 'Recette release',
      content: '# Étapes',
      isPinned: true,
    })

    const deleted = await page.request.delete(`${API}/notes/${created.id}`)
    expect(deleted.ok()).toBe(true)
    expect(await listNotes(page.request)).toEqual([])
  })

  test('refuse un titre vide ou trop long et répond 404 pour une note inconnue', async ({ page }) => {
    expect((await page.request.post(`${API}/notes`, { data: { title: '   ' } })).status()).toBe(400)
    expect(
      (await page.request.post(`${API}/notes`, { data: { title: 'x'.repeat(NOTE_TITLE_MAX_LENGTH + 1) } })).status(),
    ).toBe(400)

    const note = await createNoteViaApi(page.request, 'Idées')
    expect((await page.request.patch(`${API}/notes/${note.id}`, { data: {} })).status()).toBe(400)
    expect((await page.request.patch(`${API}/notes/${note.id + 100}`, { data: { title: 'X' } })).status()).toBe(404)
    expect((await page.request.delete(`${API}/notes/${note.id + 100}`)).status()).toBe(404)
    expect((await page.request.get(`${API}/notes/${note.id + 100}/backlinks`)).status()).toBe(404)
  })

  test('liste les notes épinglées d’abord, puis les plus récemment modifiées', async ({ page }) => {
    const first = await createNoteViaApi(page.request, 'Première')
    await createNoteViaApi(page.request, 'Deuxième')
    await createNoteViaApi(page.request, 'Épinglée', { isPinned: true })

    expect((await listNotes(page.request)).map((note) => note.title)).toEqual(['Épinglée', 'Deuxième', 'Première'])

    // Modifiée en dernier, la première remonte sous l'épinglée
    await page.request.patch(`${API}/notes/${first.id}`, { data: { content: 'Mise à jour' } })
    expect((await listNotes(page.request)).map((note) => note.title)).toEqual(['Épinglée', 'Première', 'Deuxième'])
  })

  test('compte les tâches qui mentionnent une note et liste les rétroliens', async ({ page }) => {
    const recette = await createNoteViaApi(page.request, 'Recette')
    const other = await createNoteViaApi(page.request, 'Autre')
    const linking = await createNoteViaApi(page.request, 'Sommaire', { content: `Voir ${mentionOf(recette)}` })

    const active = await createTaskViaApi(page.request, 'Préparer la release')
    await setTaskDescription(page.request, active.id, `Suivre ${mentionOf(recette)} et ${mentionOf(recette)}`)
    const archived = await createTaskViaApi(page.request, 'Release précédente')
    await setTaskDescription(page.request, archived.id, `Fait selon ${mentionOf(recette)}`)
    expect((await page.request.put(`${API}/tasks/${archived.id}`)).ok()).toBe(true)
    // Id qui commence comme celui de la recette (`note:10` pour `note:1`) : pas une mention de la recette
    const unrelated = await createTaskViaApi(page.request, 'Sans rapport')
    await setTaskDescription(page.request, unrelated.id, `Voir [lien](note:${recette.id}0) et ${mentionOf(other)}`)

    expect((await getNote(page.request, recette.id))?.mentionCount).toBe(2)
    expect((await getNote(page.request, other.id))?.mentionCount).toBe(1)
    expect((await getNote(page.request, linking.id))?.mentionCount).toBe(0)

    const res = await page.request.get(`${API}/notes/${recette.id}/backlinks`)
    expect(res.ok()).toBe(true)
    const backlinks = await res.json()
    expect(
      backlinks.tasks.map((task: { title: string; isHistorized: boolean }) => [task.title, task.isHistorized]),
    ).toEqual([
      ['Préparer la release', false],
      ['Release précédente', true],
    ])
    expect(backlinks.notes).toEqual([{ id: linking.id, title: 'Sommaire' }])
  })

  test('exporte puis réimporte les notes avec leurs ids, et refuse un id en double', async ({ page }) => {
    const note = await createNoteViaApi(page.request, 'Recette', { content: 'Étapes', isPinned: true })
    const task = await createTaskViaApi(page.request, 'Préparer la release')
    await setTaskDescription(page.request, task.id, `Suivre ${mentionOf(note)}`)

    const exported = await (await page.request.get(`${API}/data/export`)).json()
    expect(exported.notes).toEqual([
      expect.objectContaining({ id: note.id, title: 'Recette', content: 'Étapes', isPinned: true }),
    ])

    await page.request.delete(`${API}/notes/${note.id}`)
    const imported = await page.request.post(`${API}/data/import`, { data: exported })
    expect(imported.ok(), await imported.text()).toBe(true)
    expect(await imported.json()).toMatchObject({ notes: 1, warnings: [] })
    expect(await getNote(page.request, note.id)).toMatchObject({ title: 'Recette', mentionCount: 1 })

    const duplicated = await page.request.post(`${API}/data/import`, {
      data: { ...exported, notes: [...exported.notes, { ...exported.notes[0], title: 'Copie' }] },
    })
    expect(duplicated.status()).toBe(400)
    expect((await duplicated.json()).problem).toEqual({ code: 'duplicateNote', params: { id: note.id } })
  })
})
