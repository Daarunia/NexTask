import { Page, Locator, expect } from '@playwright/test'

/**
 * Objet page du tableau Kanban et de l'écran de tâche (KanbanTaskDialog).
 *
 * Regroupe le ciblage et les gestes de l'écran de tâche : ouverture en
 * création / édition depuis une colonne, remplissage des champs, sauvegarde,
 * annulation et archivage d'une carte.
 */
export class TaskBoard {
  readonly page: Page

  // Écran de tâche (KanbanTaskDialog)
  readonly dialog: Locator
  readonly titleInput: Locator
  readonly titleError: Locator
  readonly versionError: Locator
  readonly descriptionEditor: Locator
  readonly descriptionInput: Locator
  readonly descriptionPlaceholder: Locator
  readonly descriptionPreview: Locator
  readonly descriptionEditButton: Locator
  readonly descriptionPreviewButton: Locator
  readonly versionSelect: Locator
  readonly versionInput: Locator
  readonly prioritySelect: Locator
  readonly startDateInput: Locator
  readonly dueDateInput: Locator
  readonly dueDateError: Locator
  readonly saveButton: Locator
  readonly cancelButton: Locator

  // Bulle de confirmation (archivage avec le paramètre « confirmer l'archivage »)
  readonly confirmPopup: Locator
  readonly confirmAcceptButton: Locator
  readonly confirmRejectButton: Locator

  // Bulle de la checklist d'une carte, ouverte par son badge (une seule à la fois)
  readonly cardChecklistPopover: Locator

  // Menu contextuel des cartes (clic droit), partagé par tout le tableau
  readonly cardMenu: Locator
  // Suggestions de l'éditeur Markdown (notes proposées par [[)
  readonly descriptionSuggestions: Locator

  /**
   * Constructeur
   * @param page Page courante
   */
  constructor(page: Page) {
    this.page = page

    this.dialog = page.getByTestId('task-dialog')
    this.titleInput = page.getByTestId('task-title-input')
    this.titleError = page.getByTestId('task-title-error')
    this.versionError = page.getByTestId('task-version-error')
    // Description Markdown (md-editor-v3) : zone de saisie CodeMirror, éditable
    // mais sans valeur de formulaire (toHaveText plutôt que toHaveValue).
    // Ouverte en aperçu quand la tâche a déjà une description.
    this.descriptionEditor = page.getByTestId('task-description-editor')
    this.descriptionInput = this.descriptionEditor.locator('.cm-content')
    this.descriptionPlaceholder = this.descriptionEditor.locator('.cm-placeholder')
    this.descriptionPreview = page.getByTestId('task-description-preview')
    this.descriptionEditButton = page.getByTestId('task-description-edit-btn')
    this.descriptionPreviewButton = page.getByTestId('task-description-preview-btn')
    this.versionSelect = page.getByTestId('task-version-select')
    // Select éditable : la version se lit et se saisit dans son <input>
    this.versionInput = this.versionSelect.locator('input')
    this.prioritySelect = page.getByTestId('task-priority-select')
    // La DatePicker PrimeVue expose un <input> interne sous le data-testid
    this.startDateInput = page.getByTestId('task-startdate-input').locator('input')
    this.dueDateInput = page.getByTestId('task-duedate-input').locator('input')
    this.dueDateError = page.getByTestId('task-duedate-error')
    this.saveButton = page.getByTestId('task-save-btn')
    this.cancelButton = page.getByTestId('task-cancel-btn')

    this.confirmPopup = page.getByTestId('confirm-popup')
    this.confirmAcceptButton = page.getByTestId('btn-confirm-accept')
    this.confirmRejectButton = page.getByTestId('btn-confirm-reject')

    this.cardChecklistPopover = page.getByTestId('card-checklist-popover')
    this.cardMenu = page.getByTestId('card-menu')
    this.descriptionSuggestions = page.locator('.cm-tooltip-autocomplete [role="option"]')
  }

  /**
   * Colonne (stage) repérée par son titre exact.
   * @param name Nom de la colonne (ex : "A faire")
   */
  column(name: string): Locator {
    return this.page.getByTestId('stage-column').filter({
      has: this.page.getByRole('heading', { name, exact: true }),
    })
  }

  /**
   * Colonne repliée, repérée par le nom porté par sa bande.
   * @param name Nom de la colonne
   */
  collapsedColumn(name: string): Locator {
    return this.page.getByTestId('stage-column').filter({
      has: this.page.getByRole('button', { name: `Déplier la liste ${name}`, exact: true }),
    })
  }

  /**
   * Replie une colonne depuis son menu.
   * @param name Nom de la colonne
   */
  async collapseStage(name: string) {
    await this.openStageMenu(name)
    await this.page.getByRole('menuitem', { name: 'Replier la liste' }).click()
    await expect(this.collapsedColumn(name)).toHaveCount(1)
  }

  /**
   * Compteur de cartes affiché à côté du titre d'une colonne.
   * @param name Nom de la colonne
   */
  columnCount(name: string): Locator {
    return this.column(name).getByTestId('stage-count')
  }

  /**
   * Carte de tâche repérée par son titre exact (sur tout le tableau).
   * @param title Titre exact de la tâche
   */
  taskCard(title: string): Locator {
    return this.page.getByTestId('task-card').filter({
      has: this.page.getByText(title, { exact: true }),
    })
  }

  /**
   * Chips de tags d'une carte, dans l'ordre d'affichage (gauche → droite).
   * @param title Titre exact de la tâche
   */
  taskCardTags(title: string): Locator {
    return this.taskCard(title).getByTestId('task-card-tag')
  }

  /**
   * Chip d'un tag sur une carte, repéré par son nom affiché.
   * @param title Titre exact de la tâche
   * @param tagName Nom exact du tag
   */
  taskCardTag(title: string, tagName: string): Locator {
    return this.taskCardTags(title).filter({ has: this.page.getByText(tagName, { exact: true }) })
  }

  /**
   * Retire un tag d'une carte sans ouvrir le dialogue. Survol du chip puis
   * clic sur sa croix.
   * @param title Titre exact de la tâche
   * @param tagName Nom exact du tag à retirer
   */
  async removeCardTag(title: string, tagName: string) {
    const chip = this.taskCardTag(title, tagName)
    await chip.hover()
    await chip.getByTestId('task-card-tag-remove').click()
  }

  /**
   * Poignée d'élargissement du dialogue de tâche, sur l'un de ses bords.
   * @param side Bord du dialogue
   */
  resizeHandle(side: 'left' | 'right'): Locator {
    return this.page.getByTestId(`task-dialog-resize-${side}`)
  }

  /**
   * Largeur affichée du dialogue de tâche, en px.
   */
  async dialogWidth(): Promise<number> {
    return this.dialog.evaluate((form) => Math.round(form.closest('.p-dialog')!.getBoundingClientRect().width))
  }

  /**
   * Glisse un bord du dialogue de tâche à l'horizontale.
   * @param side Bord saisi
   * @param dx Déplacement en px, positif vers la droite
   */
  async dragDialogEdge(side: 'left' | 'right', dx: number) {
    const box = (await this.resizeHandle(side).boundingBox())!
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    await this.page.mouse.move(x, y)
    await this.page.mouse.down()
    await this.page.mouse.move(x + dx, y, { steps: 5 })
    await this.page.mouse.up()
  }

  /**
   * Clique sur un bouton du dialogue de tâche une fois le défilement retombé.
   * Playwright fait défiler le dialogue pour amener le bouton en vue (petit écran
   * de la CI), et l'événement de défilement, livré à l'image suivante,
   * refermerait aussitôt la bulle de confirmation ouverte par ce clic.
   * @param button Bouton du dialogue
   */
  async clickSettled(button: Locator) {
    await button.scrollIntoViewIfNeeded()
    await this.page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    )
    await button.click()
  }

  /**
   * Clique sur le fond du dialogue de tâche, dans le coin haut gauche, hors du
   * dialogue centré.
   */
  async clickDialogBackdrop() {
    await this.page.locator('.p-dialog-mask').click({ position: { x: 5, y: 5 } })
  }

  /**
   * Ferme le dialogue de tâche sans enregistrer, par Annuler ou la croix, en
   * confirmant l'abandon si une saisie est en cours.
   * @param button Bouton de fermeture, Annuler par défaut
   */
  async discardDialog(button: Locator = this.cancelButton) {
    // Bouton recliqué si la bulle s'est refermée avant le clic sur « Abandonner »
    await expect(async () => {
      if (await this.dialog.isHidden()) return
      if (!(await this.confirmPopup.isVisible())) await this.clickSettled(button)
      if (await this.confirmPopup.isVisible()) await this.confirmAcceptButton.click({ timeout: 2000 })
      await expect(this.dialog).toBeHidden({ timeout: 1000 })
    }).toPass({ timeout: 20000 })
  }

  /**
   * Ouvre le menu contextuel d'une carte par un clic droit sur son titre.
   * @param title Titre exact de la tâche
   */
  async openCardMenu(title: string) {
    await this.taskCard(title).getByTestId('task-card-open').click({ button: 'right' })
    await expect(this.cardMenu).toBeVisible()
  }

  /**
   * Entrée du menu contextuel ouvert, sous-menu compris.
   * @param name Libellé exact
   */
  cardMenuItem(name: string): Locator {
    return this.cardMenu.getByRole('menuitem', { name, exact: true })
  }

  /**
   * Déplace une carte en bas d'une autre colonne par son menu contextuel.
   * @param title Titre exact de la tâche
   * @param columnName Colonne d'arrivée
   */
  async moveCardTo(title: string, columnName: string) {
    await this.openCardMenu(title)
    await this.cardMenuItem('Déplacer vers').hover()
    await this.cardMenuItem(columnName).click()
    await expect(this.cardMenu).toBeHidden()
  }

  /**
   * Ouvre l'écran de tâche en mode création depuis une colonne.
   * @param columnName Nom de la colonne
   */
  async openCreateDialog(columnName: string) {
    await this.column(columnName).getByTestId('btn-add-task').click()
    await this.waitForDialogOpened()
  }

  /**
   * Ouvre l'écran de tâche en mode édition pour une carte donnée.
   * @param title Titre exact de la tâche à éditer
   */
  async openEditDialog(title: string) {
    const card = this.taskCard(title)
    await card.hover()
    await card.getByTestId('btn-edit-task').click()
    await this.waitForDialogOpened()
  }

  /**
   * Attend que l'écran de tâche soit affiché et que son animation d'ouverture
   * (zoom de 300 ms) soit terminée. Pendant le zoom, Playwright peut faire défiler
   * le dialogue pour amener en vue un champ qu'il croit masqué, sur le petit écran
   * de la CI. L'événement de défilement n'arrive qu'à la frame suivante, une fois le
   * popover des tags ouvert par le clic, et PrimeVue le referme aussitôt.
   */
  async waitForDialogOpened() {
    await expect(this.dialog).toBeVisible()
    await this.dialog.evaluate(async (form) => {
      const dialog = form.closest('.p-dialog')
      await Promise.allSettled(dialog?.getAnimations().map((animation) => animation.finished) ?? [])
    })
  }

  /**
   * Sélectionne une version proposée par les paramètres, depuis la flèche du
   * Select éditable (un clic dans le champ y place seulement le curseur). La
   * saisie ouvre déjà la liste, que la flèche refermerait.
   * @param version Libellé de la version (ex : "1.4.5")
   */
  async selectVersion(version: string) {
    const option = this.page.getByRole('option', { name: version, exact: true })
    if (!(await option.isVisible())) await this.versionSelect.locator('[data-pc-section="dropdown"]').click()
    await option.click()
  }

  /**
   * Saisit une version au clavier, hors de celles des paramètres.
   * @param version Version saisie
   */
  async typeVersion(version: string) {
    await this.versionInput.fill(version)
  }

  /**
   * Sélectionne le 1er jour du mois affiché dans la DatePicker (la saisie
   * clavier étant désactivée sur ce composant, on pilote le calendrier).
   * @returns La date attendue au format affiché "jj/mm/aaaa" (partie date seule)
   */
  async pickStartDateFirstOfMonth(): Promise<string> {
    await this.startDateInput.click()
    const panel = this.page.locator('.p-datepicker-panel')
    await expect(panel).toBeVisible()

    // Cellule "1" du mois courant (on exclut les jours débordant des autres mois)
    await panel.locator('td:not(.p-datepicker-other-month) span').filter({ hasText: /^1$/ }).first().click()

    // Referme l'overlay (showTime le laisse ouvert) pour libérer le bouton Save.
    // Sûr ici : la date est déjà sélectionnée au clic, Escape ne l'annule pas.
    await this.page.keyboard.press('Escape')
    await expect(panel).toBeHidden()

    const now = new Date()
    const mm = String(now.getMonth() + 1).padStart(2, '0')
    return `01/${mm}/${now.getFullYear()}`
  }

  /**
   * Efface la date de début via le bouton « Effacer » de la barre de boutons
   * de la DatePicker (showButtonBar), qui remet le modèle à null et referme
   * l'overlay.
   */
  async clearStartDate() {
    await this.startDateInput.click()
    const panel = this.page.locator('.p-datepicker-panel')
    await expect(panel).toBeVisible()

    await panel.getByRole('button', { name: 'Effacer', exact: true }).click()
    await expect(panel).toBeHidden()
    await expect(this.startDateInput).toHaveValue('')
  }

  /**
   * Saisit la description, en passant d'abord en écriture (sans effet si le
   * champ y est déjà, utile s'il s'est ouvert en aperçu).
   * @param text Texte Markdown
   */
  async fillDescription(text: string) {
    await this.descriptionEditButton.click()
    await this.descriptionInput.fill(text)
  }

  /**
   * Choisit une priorité dans le dialogue de tâche.
   * @param label Libellé de la priorité (ex : "Haute")
   */
  async selectPriority(label: string) {
    await this.prioritySelect.click()
    await this.page.getByRole('option', { name: label, exact: true }).click()
    await expect(this.prioritySelect).toContainText(label)
  }

  /**
   * Saisit l'échéance au clavier, validée en quittant le champ.
   * @param day Jour `YYYY-MM-DD`
   */
  async fillDueDate(day: string) {
    const [year, month, date] = day.split('-')
    const displayed = `${date}/${month}/${year}`
    await this.dueDateInput.fill(displayed)
    await this.titleInput.click()
    await expect(this.dueDateInput).toHaveValue(displayed)
  }

  /** Efface l'échéance via le bouton « Effacer » de son calendrier. */
  async clearDueDate() {
    await this.dueDateInput.click()
    const panel = this.page.locator('.p-datepicker-panel')
    await expect(panel).toBeVisible()

    await panel.getByRole('button', { name: 'Effacer', exact: true }).click()
    await expect(panel).toBeHidden()
    await expect(this.dueDateInput).toHaveValue('')
  }

  /**
   * Repère d'échéance d'une carte, absent sans échéance.
   * @param title Titre exact de la tâche
   */
  cardDueDate(title: string): Locator {
    return this.taskCard(title).getByTestId('task-card-due-date')
  }

  /**
   * Date de début d'une carte, absente sans date.
   * @param title Titre exact de la tâche
   */
  cardStartDate(title: string): Locator {
    return this.taskCard(title).getByTestId('task-card-date')
  }

  /**
   * Choisit une entrée d'un sous-menu de dates du menu contextuel d'une carte.
   * @param title Titre exact de la tâche
   * @param menu Sous-menu
   * @param label Libellé de l'entrée (ex : "Demain")
   */
  async setCardDate(title: string, menu: 'Date de début' | 'Échéance', label: string) {
    await this.openCardMenu(title)
    await this.cardMenuItem(menu).hover()
    await this.cardMenuItem(label).click()
    await expect(this.cardMenu).toBeHidden()
  }

  /**
   * Repère de priorité d'une carte, absent sans priorité.
   * @param title Titre exact de la tâche
   */
  cardPriority(title: string): Locator {
    return this.taskCard(title).getByTestId('task-card-priority')
  }

  /**
   * Change la priorité d'une carte par son menu contextuel.
   * @param title Titre exact de la tâche
   * @param label Libellé de la priorité (ex : "Haute")
   */
  async setCardPriority(title: string, label: string) {
    await this.openCardMenu(title)
    await this.cardMenuItem('Priorité').hover()
    await this.cardMenuItem(label).click()
    await expect(this.cardMenu).toBeHidden()
  }

  /**
   * Icône d'une carte signalant que la tâche a une description.
   * @param title Titre exact de la tâche
   */
  cardDescriptionIcon(title: string): Locator {
    return this.taskCard(title).getByTestId('task-card-description')
  }

  /**
   * Nombre de notes mentionnées par la description d'une carte, absent sans mention.
   * @param title Titre exact de la tâche
   */
  cardNotesBadge(title: string): Locator {
    return this.taskCard(title).getByTestId('task-card-notes')
  }

  /**
   * Pastille d'une mention de note dans l'aperçu de la description.
   * @param title Texte affiché de la mention
   */
  descriptionMention(title: string): Locator {
    return this.descriptionPreview.locator('a.note-mention', { hasText: title })
  }

  /**
   * Suggestion de l'éditeur Markdown, repérée par son libellé.
   * @param label Libellé de la suggestion (titre de note, « Créer la note « … » »)
   */
  descriptionSuggestion(label: string): Locator {
    return this.descriptionSuggestions.filter({ hasText: label })
  }

  /**
   * Trombone et nombre de documents d'une carte, absent sans document.
   * @param title Titre exact de la tâche
   */
  cardDocumentsBadge(title: string): Locator {
    return this.taskCard(title).getByTestId('task-card-documents')
  }

  /**
   * Badge d'avancement de la checklist d'une carte (« 2/3 »), absent sans point.
   * @param title Titre exact de la tâche
   */
  cardChecklistBadge(title: string): Locator {
    return this.taskCard(title).getByTestId('task-card-checklist')
  }

  /**
   * Bouton du badge de checklist d'une carte, qui ouvre la bulle des points.
   * @param title Titre exact de la tâche
   */
  cardChecklistButton(title: string): Locator {
    return this.taskCard(title).getByTestId('btn-card-checklist')
  }

  /**
   * Case d'un point dans la bulle de checklist d'une carte, repérée par le texte du point.
   * @param text Texte exact du point
   */
  cardChecklistCheck(text: string): Locator {
    return this.cardChecklistPopover.getByRole('checkbox', { name: text, exact: true })
  }

  /**
   * Bouton de la barre d'outils de l'éditeur Markdown, repéré par son infobulle.
   * @param title Infobulle du bouton (ex : "Gras")
   */
  descriptionToolbarButton(title: string): Locator {
    return this.descriptionEditor.getByRole('button', { name: title, exact: true })
  }

  /**
   * Remplit les champs présents puis enregistre (création ou édition selon le
   * dialog ouvert). Les champs non fournis sont laissés en l'état.
   */
  async fillAndSave(data: { title?: string; description?: string; version?: string }) {
    if (data.title !== undefined) await this.titleInput.fill(data.title)
    if (data.description !== undefined) await this.fillDescription(data.description)
    if (data.version !== undefined) await this.selectVersion(data.version)

    await this.saveButton.click()
    await expect(this.dialog).toBeHidden()
  }

  /**
   * Crée une tâche complète dans une colonne (ouverture + saisie + save).
   * @param columnName Nom de la colonne
   * @param data Données de la tâche
   */
  async createTask(columnName: string, data: { title: string; description?: string; version?: string }) {
    await this.openCreateDialog(columnName)
    await this.fillAndSave(data)
  }

  /**
   * Archive une carte via son bouton corbeille.
   * @param title Titre exact de la tâche à archiver
   */
  async archiveTask(title: string) {
    const card = this.taskCard(title)
    await card.hover()
    await card.getByTestId('btn-archive-task').click()
  }

  /**
   * Ouvre le formulaire "Ajouter une liste" et saisit un nom (sans valider).
   * @param name Nom de la colonne à saisir
   */
  async startAddStage(name: string) {
    await this.page.getByTestId('btn-add-stage').click()
    await this.page.getByTestId('stage-name-input').fill(name)
  }

  /** Annule le formulaire d'ajout de colonne. */
  async cancelAddStage() {
    await this.page.getByTestId('btn-cancel-stage').click()
  }

  /**
   * Ajoute une nouvelle colonne via le formulaire "Ajouter une liste".
   * @param name Nom de la colonne à créer
   */
  async addStage(name: string) {
    await this.startAddStage(name)
    await this.page.getByTestId('btn-confirm-stage').click()
    await expect(this.column(name)).toHaveCount(1)
  }

  /**
   * Renomme une colonne : double-clic sur son titre puis saisie du nouveau nom.
   * @param oldName Nom actuel
   * @param newName Nouveau nom
   */
  async renameStage(oldName: string, newName: string) {
    await this.page.getByRole('heading', { name: oldName, exact: true }).dblclick()
    const input = this.page.getByTestId('stage-edit-input')
    await input.fill(newName)
    await input.press('Enter')
    await expect(this.page.getByRole('heading', { name: newName, exact: true })).toBeVisible()
  }

  /**
   * Noms des colonnes, dans l'ordre d'affichage (gauche → droite).
   */
  async stageTitles(): Promise<string[]> {
    const titles = await this.page.getByTestId('stage-title').allInnerTexts()
    return titles.map((t) => t.trim())
  }

  /**
   * Ordre des seules colonnes connues (parmi `known`).
   * Robuste aux colonnes seedées/préexistantes de la base partagée.
   * @param known Noms de colonnes de test à conserver
   */
  async orderedStagesAmong(known: string[]): Promise<string[]> {
    const all = await this.stageTitles()
    return all.filter((t) => known.includes(t))
  }

  /**
   * Déplace une colonne juste avant une autre (les colonnes sont horizontales,
   * on dépose près du bord gauche de la cible). Poignée = le titre (.stage-handle).
   * @param sourceName Colonne à déplacer
   * @param targetName Colonne de référence
   */
  async dragStageBefore(sourceName: string, targetName: string) {
    const source = this.page.getByRole('heading', {
      name: sourceName,
      exact: true,
    })
    const target = this.page.getByRole('heading', {
      name: targetName,
      exact: true,
    })

    await source.scrollIntoViewIfNeeded()
    const sb = await source.boundingBox()
    const tb = await target.boundingBox()
    if (!sb || !tb) throw new Error('Poignée de colonne introuvable pour le drag')

    const grabX = sb.x + sb.width / 2
    const grabY = sb.y + sb.height / 2
    const dropX = tb.x + 4
    const dropY = tb.y + tb.height / 2

    await this.page.mouse.move(grabX, grabY)
    await this.page.mouse.down()
    // Amorce horizontale (> fallbackTolerance)
    await this.page.mouse.move(grabX - 12, grabY, { steps: 6 })
    await this.page.mouse.move(dropX, dropY, { steps: 25 })
    await this.page.mouse.move(dropX, dropY, { steps: 5 })
    await this.page.mouse.up()
  }

  /**
   * Ouvre le menu contextuel (⋮) d'une colonne.
   * @param name Nom de la colonne
   */
  async openStageMenu(name: string) {
    const button = this.column(name).getByTestId('btn-stage-menu')

    // Défilement avant le clic
    await button.scrollIntoViewIfNeeded()
    await button.click()
    await expect(this.page.getByRole('menuitem', { name: 'Supprimer' })).toBeVisible()
  }

  /**
   * Supprime une colonne via son menu contextuel (item "Supprimer").
   * @param name Nom de la colonne à supprimer
   */
  async deleteStage(name: string) {
    await this.openStageMenu(name)
    await this.page.getByRole('menuitem', { name: 'Supprimer' }).click()
  }

  /**
   * Titres des cartes d'une colonne, dans l'ordre d'affichage (haut → bas).
   * @param columnName Nom de la colonne
   */
  async columnTaskTitles(columnName: string): Promise<string[]> {
    const titles = await this.column(columnName).getByTestId('task-card-open').allInnerTexts()
    return titles.map((t) => t.trim())
  }

  /**
   * Ordre des seules tâches connues (parmi `known`) dans une colonne.
   *
   * Utile car la base est partagée : on ignore d'éventuelles cartes préexistantes
   * pour n'asserter que sur l'ordre relatif de nos tâches de test.
   * @param columnName Nom de la colonne
   * @param known Titres de test à conserver
   */
  async orderedTitlesAmong(columnName: string, known: string[]): Promise<string[]> {
    const all = await this.columnTaskTitles(columnName)
    return all.filter((t) => known.includes(t))
  }

  /**
   * Geste de drag bas niveau, compatible avec le mode fallback de SortableJS.
   *
   * On saisit la carte près de son bord gauche (au-dessus du titre, loin des
   * boutons d'action), on franchit le seuil `fallbackTolerance`, puis on approche
   * la cible en plusieurs paliers avant de relâcher.
   *
   * Le point de dépôt est calculé après la mise en vue de la carte source : ce
   * défilement peut déplacer la cible (colonne ou tableau qui défile), et une
   * position mesurée avant fait lâcher la carte à côté (échec observé en CI).
   * @param sourceTitle Titre de la carte à déplacer
   * @param dropPoint Calcul du point de dépôt, une fois la source en vue
   */
  private async performDrag(sourceTitle: string, dropPoint: () => Promise<{ x: number; y: number }>) {
    const source = this.taskCard(sourceTitle)
    await source.scrollIntoViewIfNeeded()
    const sb = await source.boundingBox()
    if (!sb) throw new Error(`Carte source introuvable : "${sourceTitle}"`)
    const { x: targetX, y: targetY } = await dropPoint()

    // Point de préhension : à gauche, sur le titre (évite les boutons à droite)
    const grabX = sb.x + 15
    const grabY = sb.y + sb.height / 2

    await this.page.mouse.move(grabX, grabY)
    await this.page.mouse.down()
    // Amorce le drag (déplacement > fallbackTolerance)
    await this.page.mouse.move(grabX, grabY + 12, { steps: 6 })
    // Approche progressive de la cible
    await this.page.mouse.move(targetX, targetY, { steps: 25 })
    // Petit palier final pour stabiliser l'index d'insertion
    await this.page.mouse.move(targetX, targetY, { steps: 5 })
    await this.page.mouse.up()
  }

  /**
   * Dépose une carte juste avant / après une autre carte (même colonne ou
   * colonne différente).
   * @param sourceTitle Carte à déplacer
   * @param targetTitle Carte de référence
   * @param where "before" (au-dessus) ou "after" (en dessous) de la cible
   */
  async dragTaskOntoCard(sourceTitle: string, targetTitle: string, where: 'before' | 'after' = 'before') {
    await this.performDrag(sourceTitle, async () => {
      const tb = await this.taskCard(targetTitle).boundingBox()
      if (!tb) throw new Error(`Carte cible introuvable : "${targetTitle}"`)

      const y = where === 'before' ? tb.y + tb.height * 0.25 : tb.y + tb.height * 0.75
      return { x: tb.x + tb.width / 2, y }
    })
  }

  /**
   * Déplace une carte à la fin d'une colonne cible (dépôt sous sa dernière
   * carte). La colonne cible doit contenir au moins une carte.
   *
   * On relâche dans la marge basse de la dernière carte (hors de la carte
   * elle-même) : SortableJS détecte alors un dépôt « après le dernier élément »
   * et ajoute en fin. Relâcher SUR la carte rend l'index dépendant de la
   * trajectoire et de la taille de la fenêtre (échec observé en CI).
   * @param sourceTitle Carte à déplacer
   * @param columnName Colonne de destination
   */
  async dragTaskToColumnEnd(sourceTitle: string, columnName: string) {
    await this.performDrag(sourceTitle, async () => {
      const last = this.column(columnName).getByTestId('task-card').last()
      const lb = await last.boundingBox()
      if (!lb) throw new Error(`Colonne "${columnName}" sans carte pour servir de cible de dépôt`)

      return { x: lb.x + lb.width / 2, y: lb.y + lb.height + 4 }
    })
  }
}
