import { test, expect } from '../../fixtures/test'
import { API } from '../../helpers/api.helper'
import { createTaskViaApi } from '../../helpers/tag.helper'
import { createNoteViaApi, getNote, listNotes, mentionOf, setTaskDescription } from '../../helpers/note.helper'

/**
 * Tests E2E de la page Notes et des mentions de notes : état vide, création
 * prête à renommer, enregistrement automatique du titre et du contenu, titre
 * vide refusé, épinglage, recherche, suppression, tâches qui mentionnent la
 * note ; puis, depuis le dialogue de tâche, mention par `[[` (note existante
 * ou créée à la volée), pastille au titre à jour, note supprimée, aperçu de
 * la note et badge de la carte.
 *
 * Isolation : base remise à zéro avant chaque test (fixture `cleanState`),
 * notes comprises.
 */

test.describe('Page Notes', () => {
  test('affiche un état vide puis crée une première note prête à renommer', async ({ page, header, notesPage }) => {
    await header.goNotes()
    await header.expectActiveEntry(header.notesButton)

    await expect(notesPage.empty).toBeVisible()
    await notesPage.createFirstButton.click()

    await expect(notesPage.titleInput).toBeFocused()
    await expect(notesPage.titleInput).toHaveValue('Nouvelle note')
    await expect(page).toHaveURL(/#\/notes\/\d+$/)

    await page.keyboard.type('Recette release')
    await notesPage.expectSaved()
    await expect(notesPage.row('Recette release')).toHaveClass(/\bon\b/)
    expect((await listNotes(page.request)).map((note) => note.title)).toEqual(['Recette release'])
  })

  test('enregistre le contenu seul et refuse un titre vide sans perdre la saisie', async ({ page, notesPage }) => {
    const note = await createNoteViaApi(page.request, 'Idées')
    await notesPage.open(note.id)

    await notesPage.fillContent('## Planning\n\n- vue semaine')
    await notesPage.expectSaved()
    await expect.poll(async () => (await getNote(page.request, note.id))?.content).toBe('## Planning\n\n- vue semaine')

    await notesPage.titleInput.fill('   ')
    await expect(notesPage.titleError).toHaveText('Le titre est obligatoire')
    await expect(notesPage.saveStatus).toHaveAttribute('data-status', 'error')
    expect((await getNote(page.request, note.id))?.title).toBe('Idées')

    // Échap revient au dernier titre enregistré
    await notesPage.titleInput.press('Escape')
    await expect(notesPage.titleInput).toHaveValue('Idées')
    await notesPage.expectSaved()
  })

  test('épingle une note en tête, filtre la liste et supprime avec confirmation', async ({ page, notesPage }) => {
    await createNoteViaApi(page.request, 'Compte rendu')
    const ideas = await createNoteViaApi(page.request, 'Idées planning', { content: 'Vue semaine' })
    await notesPage.open(ideas.id)
    expect(await notesPage.titles()).toEqual(['Idées planning', 'Compte rendu'])

    await notesPage.row('Compte rendu').click()
    await notesPage.pinButton.click()
    await expect(notesPage.pinButton).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(() => notesPage.titles()).toEqual(['Compte rendu', 'Idées planning'])

    // Recherche dans le titre et le contenu, sans accents
    await notesPage.search.fill('semaine')
    await expect.poll(() => notesPage.titles()).toEqual(['Idées planning'])
    await notesPage.search.fill('introuvable')
    await expect(notesPage.noMatch).toBeVisible()
    await notesPage.search.fill('')

    await notesPage.menuButton.click()
    await page.getByRole('menuitem', { name: 'Supprimer' }).click()
    await page.getByTestId('btn-confirm-accept').click()
    await expect.poll(() => notesPage.titles()).toEqual(['Idées planning'])
    await expect(notesPage.titleInput).toHaveValue('Idées planning')
  })

  test('liste les tâches qui mentionnent la note et ouvre la tâche sur le tableau', async ({
    page,
    notesPage,
    taskBoard,
  }) => {
    const note = await createNoteViaApi(page.request, 'Recette')
    const task = await createTaskViaApi(page.request, 'Préparer la release')
    await setTaskDescription(page.request, task.id, `Suivre ${mentionOf(note)}`)
    await createNoteViaApi(page.request, 'Sommaire', { content: `Voir ${mentionOf(note)}` })

    await notesPage.open(note.id)
    await expect(notesPage.backlinksTitle).toHaveText('Mentionnée dans 1 tâche')
    await expect(notesPage.backlinkTasks).toHaveCount(1)
    await expect(notesPage.backlinkTasks).toContainText('Préparer la release')
    await expect(notesPage.backlinkNotes).toHaveText(['Sommaire'])
    await expect(notesPage.row('Recette').getByTestId('note-row-mentions')).toHaveText('1 tâche')

    await notesPage.backlinkTasks.click()
    await taskBoard.waitForDialogOpened()
    await expect(taskBoard.titleInput).toHaveValue('Préparer la release')
  })
})

test.describe('Mentions de notes dans une tâche', () => {
  test('[[ propose les notes et insère la mention choisie', async ({ page, taskBoard }) => {
    const note = await createNoteViaApi(page.request, 'Recette release')
    await createNoteViaApi(page.request, 'Idées planning')
    await createTaskViaApi(page.request, 'Préparer la release')
    await page.reload()

    await taskBoard.openEditDialog('Préparer la release')
    await taskBoard.descriptionInput.click()
    await page.keyboard.type('Suivre [[rece')

    await expect(taskBoard.descriptionSuggestions).toHaveText(['Recette release', 'Créer la note « rece »'])
    await taskBoard.descriptionSuggestion('Recette release').click()
    await expect(taskBoard.descriptionInput).toHaveText(`Suivre ${mentionOf(note)}`)

    // En aperçu, la mention est une pastille au titre de la note
    await taskBoard.descriptionPreviewButton.click()
    await expect(taskBoard.descriptionMention('Recette release')).toBeVisible()

    await taskBoard.saveButton.click()
    await expect(taskBoard.dialog).toBeHidden()
    await expect(taskBoard.cardNotesBadge('Préparer la release')).toHaveText('1')
  })

  test('crée une note depuis les suggestions de [[', async ({ page, taskBoard }) => {
    const task = await createTaskViaApi(page.request, 'Préparer la release')
    await page.reload()

    await taskBoard.openEditDialog('Préparer la release')
    await taskBoard.descriptionInput.click()
    await page.keyboard.type('[[Checklist QA')
    await taskBoard.descriptionSuggestion('Créer la note « Checklist QA »').click()

    await expect.poll(async () => (await listNotes(page.request)).map((note) => note.title)).toEqual(['Checklist QA'])
    const [created] = await listNotes(page.request)
    await expect(taskBoard.descriptionInput).toHaveText(mentionOf(created))

    await taskBoard.saveButton.click()
    await expect(taskBoard.dialog).toBeHidden()
    const saved = (await (await page.request.get(`${API}/tasks/${task.id}`)).json()) as { description: string }
    expect(saved.description).toBe(mentionOf(created))
  })

  test('affiche le titre à jour, signale une note supprimée et ouvre la note en aperçu', async ({
    page,
    taskBoard,
    notesPage,
  }) => {
    const note = await createNoteViaApi(page.request, 'Ancien titre', { content: 'Étapes de recette' })
    const gone = await createNoteViaApi(page.request, 'Vieille note')
    const task = await createTaskViaApi(page.request, 'Préparer la release')
    await setTaskDescription(page.request, task.id, `Suivre ${mentionOf(note)} et ${mentionOf(gone)}`)
    await page.request.patch(`${API}/notes/${note.id}`, { data: { title: 'Recette release' } })
    await page.request.delete(`${API}/notes/${gone.id}`)
    await page.reload()

    // La note supprimée ne compte plus sur la carte
    await expect(taskBoard.cardNotesBadge('Préparer la release')).toHaveText('1')

    await taskBoard.openEditDialog('Préparer la release')
    await expect(taskBoard.descriptionMention('Recette release')).toBeVisible()
    await expect(taskBoard.descriptionMention('Vieille note')).toHaveClass(/note-mention-missing/)

    // Le clic ouvre la note par-dessus le dialogue, sans proposer de quitter la page
    await taskBoard.descriptionMention('Recette release').click()
    await expect(notesPage.peek).toBeVisible()
    await expect(notesPage.peekTitleInput).toHaveValue('Recette release')
    await expect(notesPage.peekOpenButton).toHaveCount(0)
    await expect(taskBoard.dialog).toBeVisible()

    // Modifiée dans l'aperçu, la note s'enregistre et la pastille suit
    await notesPage.peekTitleInput.fill('Recette 1.13')
    await notesPage.expectSaved(notesPage.peek.getByTestId('note-save-status'))
    await notesPage.peekCloseButton.click()
    await expect(notesPage.peek).toBeHidden()
    await expect(taskBoard.descriptionMention('Recette 1.13')).toBeVisible()
  })
})
