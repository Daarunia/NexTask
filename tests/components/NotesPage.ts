import { Page, Locator, expect } from '@playwright/test'

/**
 * Objet de la page Notes (liste des notes et note ouverte, en deux volets),
 * et du volet d'aperçu d'une note ouvert depuis une mention.
 */
export class NotesPage {
  /**
   * Attributs
   */
  readonly page: Page
  readonly root: Locator
  readonly newButton: Locator
  readonly createFirstButton: Locator
  readonly empty: Locator
  readonly noSelection: Locator
  readonly search: Locator
  readonly noMatch: Locator
  readonly rows: Locator
  readonly editor: Locator
  readonly titleInput: Locator
  readonly titleError: Locator
  readonly saveStatus: Locator
  readonly pinButton: Locator
  readonly menuButton: Locator
  readonly contentEditor: Locator
  readonly contentInput: Locator
  readonly contentPreview: Locator
  readonly contentEditButton: Locator
  readonly contentPreviewButton: Locator
  readonly backlinks: Locator
  readonly backlinksTitle: Locator
  readonly backlinkTasks: Locator
  readonly backlinkNotes: Locator
  readonly peek: Locator
  readonly peekTitleInput: Locator
  readonly peekOpenButton: Locator
  readonly peekCloseButton: Locator

  /**
   * Constructeur
   *
   * @param page Current page
   */
  constructor(page: Page) {
    this.page = page
    this.root = page.getByTestId('notes-page')
    this.newButton = this.root.getByTestId('btn-new-note')
    this.createFirstButton = this.root.getByTestId('btn-create-first-note')
    this.empty = this.root.getByTestId('notes-empty')
    this.noSelection = this.root.getByTestId('note-no-selection')
    this.search = this.root.getByTestId('note-search')
    this.noMatch = this.root.getByTestId('note-no-match')
    this.rows = this.root.getByTestId('note-row')
    this.editor = this.root.getByTestId('note-editor')
    this.titleInput = this.editor.getByTestId('note-title-input')
    this.titleError = this.editor.getByTestId('note-title-error')
    this.saveStatus = this.editor.getByTestId('note-save-status')
    this.pinButton = this.editor.getByTestId('btn-note-pin')
    this.menuButton = this.editor.getByTestId('btn-note-menu')
    this.contentEditor = this.editor.getByTestId('note-content-editor')
    this.contentInput = this.contentEditor.locator('.cm-content')
    this.contentPreview = this.editor.getByTestId('note-content-preview')
    this.contentEditButton = this.editor.getByTestId('note-content-edit-btn')
    this.contentPreviewButton = this.editor.getByTestId('note-content-preview-btn')
    this.backlinks = this.editor.getByTestId('note-backlinks')
    this.backlinksTitle = this.backlinks.getByTestId('note-backlinks-title')
    this.backlinkTasks = this.backlinks.getByTestId('note-backlink-task')
    this.backlinkNotes = this.backlinks.getByTestId('note-backlink-note')
    this.peek = page.getByTestId('note-peek')
    this.peekTitleInput = this.peek.getByTestId('note-title-input')
    this.peekOpenButton = this.peek.getByTestId('btn-note-peek-open')
    this.peekCloseButton = this.peek.getByTestId('btn-note-peek-close')
  }

  /**
   * Ouvre la page Notes par l'URL, sur une note ou sans sélection.
   * @param id Id de la note, absent pour la page sans sélection
   */
  async open(id?: number) {
    await this.page.evaluate(
      (hash) => {
        globalThis.location.hash = hash
      },
      `#/notes${id === undefined ? '' : `/${id}`}`,
    )
    await expect(this.root).toBeVisible()
  }

  /**
   * Ligne d'une note dans le volet gauche, repérée par son titre exact.
   * @param title Titre exact de la note
   */
  row(title: string): Locator {
    return this.rows.filter({ has: this.page.getByTestId('note-row-title').getByText(title, { exact: true }) })
  }

  /**
   * Titres des notes affichées, dans l'ordre de la liste (haut → bas).
   */
  async titles(): Promise<string[]> {
    return (await this.rows.getByTestId('note-row-title').allInnerTexts()).map((title) => title.trim())
  }

  /**
   * Remplace le contenu de la note ouverte, en passant d'abord en écriture.
   * @param text Texte Markdown
   */
  async fillContent(text: string) {
    await this.contentEditButton.click()
    await this.contentInput.fill(text)
  }

  /**
   * Attend la fin de l'enregistrement automatique de la note ouverte.
   * @param status Indicateur d'enregistrement (celui de la page par défaut)
   */
  async expectSaved(status: Locator = this.saveStatus) {
    await expect(status).toHaveAttribute('data-status', 'saved')
  }
}
