import { templateKey, type TaskItemRow } from './checklist.helper.js'
import {
  CHECKLIST_ITEM_MAX_LENGTH,
  CHECKLIST_MAX_ITEMS,
  CHECKLIST_TEMPLATE_NAME_MAX_LENGTH,
} from '../../shared/checklist.constants.js'
import type { ImportProblem } from '../../shared/data.constants.js'
import { TAG_COLORS, type TagColor } from '../../shared/tag.constants.js'
import { boardKey } from '../../shared/board.helper.js'
import { NOTE_CONTENT_MAX_LENGTH, NOTE_TITLE_MAX_LENGTH } from '../../shared/note.constants.js'
import { SAVED_FILTER_QUERY_MAX_LENGTH } from '../../shared/savedFilter.constants.js'
import { savedFilterKey } from '../../shared/savedFilter.helper.js'
import { knownPriorities, knownStatuses } from './savedFilter.helper.js'
import { sanitizeDocumentName, uniqueDocumentName } from '../../shared/document.helper.js'

/**
 * Helpers purs de l'import (POST /data/import), sans accès à la base. Les
 * checklists d'abord, puis les tableaux, puis les documents.
 *
 * Le schéma d'import ne borne ni la longueur des textes ni le nombre de points,
 * car un fichier un peu trop gros ne doit pas faire refuser tout l'import. Les
 * textes et les listes sont donc ramenés ici aux limites partagées, et chaque
 * correction remonte en `ImportProblem`, journalisée et renvoyée avec le
 * résultat de l'import.
 */

/** Point de la checklist d'une tâche, tel qu'exporté. */
export interface ExportedChecklistItem {
  text: string
  isChecked?: boolean
  checkedAt?: string | null
}

/** Modèle de checklist, tel qu'exporté. */
export interface ExportedChecklistTemplate {
  name: string
  position?: number
  items?: string[]
}

/** Modèle prêt à écrire, nom nettoyé et points dans les limites. */
export interface ImportedTemplate {
  name: string
  nameKey: string
  position: number
  items: string[]
}

/** Liste de points ramenée aux limites. */
interface ClampedItems<T> {
  items: T[]
  clamped: boolean // vrai si un texte a été raccourci ou des points retirés
}

// Nom d'un document importé dont il ne reste rien une fois nettoyé
const IMPORTED_DOCUMENT_NAME = 'document'

/** Paramètres communs aux messages des listes raccourcies. */
const LIMIT_PARAMS = { maxItems: CHECKLIST_MAX_ITEMS, maxLength: CHECKLIST_ITEM_MAX_LENGTH }

/**
 * Coupe un texte à `maxLength` caractères sans séparer les deux moitiés d'un
 * caractère hors du plan de base (émoji), puis retire les blancs de fin.
 *
 * @param text Texte déjà nettoyé
 * @param maxLength Longueur maximale
 */
export function truncateText(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text
  let cut = text.slice(0, maxLength)
  const last = cut.codePointAt(cut.length - 1) ?? 0
  // Moitié haute d'une paire de substitution, privée de sa moitié basse
  if (last >= 0xd800 && last <= 0xdbff) cut = cut.slice(0, -1)
  return cut.trimEnd()
}

/**
 * Texte d'un point importé, sur une seule ligne et sans blancs autour. Les
 * retours à la ligne, refusés à la saisie, deviennent des espaces.
 *
 * @param text Texte lu dans le fichier
 */
export function cleanItemText(text: string): string {
  return text.replaceAll(/[\r\n]+/g, ' ').trim()
}

/**
 * Ramène une liste de points aux limites partagées. Les textes sont nettoyés
 * (cf. cleanItemText), les vides retirés sans être signalés, les trop longs
 * raccourcis et les points au-delà du nombre maximal retirés.
 *
 * @param items Points lus dans le fichier, dans l'ordre
 */
export function clampChecklistItems<T extends { text: string }>(items: readonly T[]): ClampedItems<T> {
  const kept: T[] = []
  let clamped = false

  for (const item of items) {
    const text = cleanItemText(item.text)
    if (text === '') continue
    if (kept.length === CHECKLIST_MAX_ITEMS) {
      clamped = true
      break
    }
    if (text.length > CHECKLIST_ITEM_MAX_LENGTH) clamped = true
    kept.push({ ...item, text: truncateText(text, CHECKLIST_ITEM_MAX_LENGTH) })
  }

  return { items: kept, clamped }
}

/**
 * Textes d'une liste de points ramenés aux limites (cf. clampChecklistItems).
 *
 * @param texts Textes lus dans le fichier
 */
function clampChecklistTexts(texts: readonly string[]): ClampedItems<string> {
  const { items, clamped } = clampChecklistItems(texts.map((text) => ({ text })))
  return { items: items.map((item) => item.text), clamped }
}

/**
 * Points de la checklist d'une tâche importée, prêts à écrire. Un point non
 * coché perd sa date de coche. Sans point, la tâche n'aura pas de checklist.
 *
 * @param taskId Id de la tâche dans le fichier
 * @param items Points lus dans le fichier, absents d'un export antérieur aux checklists
 * @returns Les points et, s'ils ont été raccourcis, l'anomalie à signaler
 */
export function importedTaskChecklist(
  taskId: number,
  items: readonly ExportedChecklistItem[] | undefined,
): { rows: TaskItemRow[]; problem: ImportProblem | null } {
  const { items: kept, clamped } = clampChecklistItems(items ?? [])
  const rows = kept.map((item, position) => {
    const isChecked = item.isChecked ?? false
    return {
      text: item.text,
      position,
      isChecked,
      checkedAt: isChecked && item.checkedAt ? new Date(item.checkedAt) : null,
    }
  })
  const problem: ImportProblem | null = clamped
    ? { code: 'taskChecklistClamped', params: { id: taskId, ...LIMIT_PARAMS } }
    : null
  return { rows, problem }
}

/**
 * Textes des points du modèle d'une série importée.
 *
 * @param seriesId Id de la série dans le fichier
 * @param texts Textes lus dans le fichier, absents d'un export antérieur aux checklists
 * @returns Les textes et, s'ils ont été raccourcis, l'anomalie à signaler
 */
export function importedSeriesChecklist(
  seriesId: number,
  texts: readonly string[] | undefined,
): { texts: string[]; problem: ImportProblem | null } {
  const { items, clamped } = clampChecklistTexts(texts ?? [])
  const problem: ImportProblem | null = clamped
    ? { code: 'recurrenceChecklistClamped', params: { id: seriesId, ...LIMIT_PARAMS } }
    : null
  return { texts: items, problem }
}

/**
 * Modèles de checklist à écrire, à partir de ceux du fichier.
 *
 * Les modèles gardent l'ordre de leur `position` (ordre du fichier à égalité
 * ou sans position) et sont renumérotés à partir de 0. Le nom est nettoyé
 * (trim) et raccourci si besoin. Un modèle dont le nom, casse mise à part,
 * est déjà pris par un modèle précédent n'est pas recréé.
 *
 * @param templates Modèles lus dans le fichier, absents d'un export antérieur aux checklists
 * @returns Les modèles à écrire et les anomalies corrigées
 */
export function planTemplateImport(templates: readonly ExportedChecklistTemplate[] | undefined): {
  templates: ImportedTemplate[]
  problems: ImportProblem[]
} {
  const ordered = (templates ?? [])
    .map((template, index) => ({ template, index }))
    .sort(
      (a, b) =>
        (a.template.position ?? Number.MAX_SAFE_INTEGER) - (b.template.position ?? Number.MAX_SAFE_INTEGER) ||
        a.index - b.index,
    )

  const planned: ImportedTemplate[] = []
  const problems: ImportProblem[] = []
  const takenKeys = new Set<string>()

  for (const { template } of ordered) {
    const trimmed = template.name.trim()
    const name = truncateText(trimmed, CHECKLIST_TEMPLATE_NAME_MAX_LENGTH)
    if (name !== trimmed) {
      problems.push({ code: 'templateNameTruncated', params: { name, maxLength: CHECKLIST_TEMPLATE_NAME_MAX_LENGTH } })
    }

    const nameKey = templateKey(name)
    if (takenKeys.has(nameKey)) {
      problems.push({ code: 'duplicateTemplateName', params: { name } })
      continue
    }
    takenKeys.add(nameKey)

    const { items, clamped } = clampChecklistTexts(template.items ?? [])
    if (clamped) problems.push({ code: 'templateChecklistClamped', params: { name, ...LIMIT_PARAMS } })

    planned.push({ name, nameKey, position: planned.length, items })
  }

  return { templates: planned, problems }
}

/**
 * Couleur d'une colonne ou d'un tableau importés, gardée si elle fait partie
 * de la palette, sinon l'élément est importé sans couleur.
 *
 * @param color Couleur lue dans le fichier
 */
export function paletteColor(color: string | null | undefined): TagColor | null {
  return TAG_COLORS.includes(color as TagColor) ? (color as TagColor) : null
}

/** Tableau, tel qu'exporté. */
export interface ExportedBoard {
  id: number
  name: string
  color?: string | null
  position: number
  createdAt?: string
}

/** Tableau prêt à écrire, nom nettoyé et couleur de la palette. */
export interface ImportedBoard {
  id: number
  name: string
  nameKey: string
  color: TagColor | null
  position: number
  createdAt?: string
}

/** Partie du fichier qui place colonnes, tâches et séries dans leurs tableaux. */
export interface BoardImportData {
  // Absent d'un export antérieur aux tableaux
  boards?: ExportedBoard[]
  stages: { id: number; boardId?: number }[]
}

/**
 * Premier doublon d'une liste de clés, ou `undefined`.
 *
 * @param keys Clés à contrôler
 */
export function firstDuplicate<T>(keys: T[]): T | undefined {
  const seen = new Set<T>()
  for (const key of keys) {
    if (seen.has(key)) return key
    seen.add(key)
  }
  return undefined
}

/**
 * Contrôle des tableaux d'un fichier. Ids et noms (casse ignorée) uniques, et
 * chaque colonne dans un tableau du fichier. Une colonne sans `boardId` prend
 * le premier tableau, elle n'est donc refusée que si le fichier déclare une
 * liste de tableaux vide. Un fichier sans `boards` (antérieur aux tableaux)
 * n'est pas contrôlé ici, tout y rejoint un tableau par défaut.
 *
 * @param data Fichier reçu
 * @returns Le motif du refus, ou `null` si les tableaux sont cohérents
 */
export function findBoardProblem(data: BoardImportData): ImportProblem | null {
  if (data.boards === undefined) return null

  const duplicateId = firstDuplicate(data.boards.map((board) => board.id))
  if (duplicateId !== undefined) return { code: 'duplicateBoard', params: { id: duplicateId } }

  const duplicateName = firstDuplicate(data.boards.map((board) => boardKey(board.name.trim())))
  if (duplicateName !== undefined) return { code: 'duplicateBoardName', params: { name: duplicateName } }

  const boardIds = new Set(data.boards.map((board) => board.id))
  for (const stage of data.stages) {
    const known = stage.boardId === undefined ? boardIds.size > 0 : boardIds.has(stage.boardId)
    if (!known) return { code: 'stageUnknownBoard', params: { id: stage.id } }
  }

  return null
}

/**
 * Tableaux à écrire, triés dans l'ordre d'affichage (position puis id, comme
 * GET /boards), le premier étant celui des colonnes sans `boardId`. Ids et
 * positions sont repris du fichier, le nom est nettoyé (trim).
 *
 * @param boards Tableaux lus dans le fichier, déjà contrôlés (cf. findBoardProblem)
 * @returns Les tableaux, `null` pour un fichier antérieur aux tableaux
 */
export function importedBoards(boards: readonly ExportedBoard[] | undefined): ImportedBoard[] | null {
  if (boards === undefined) return null
  return boards
    .map((board) => {
      const name = board.name.trim()
      return {
        id: board.id,
        name,
        nameKey: boardKey(name),
        color: paletteColor(board.color),
        position: board.position,
        createdAt: board.createdAt,
      }
    })
    .sort((a, b) => a.position - b.position || a.id - b.id)
}

/** Choix du tableau des éléments importés (cf. boardPlacement). */
export interface BoardPlacement {
  // Tableau d'une colonne du fichier
  stage(boardId: number | undefined): number
  // Tableau d'une tâche archivée ou d'une série sans colonne, null s'il est inconnu
  kept(boardId: number | null | undefined): number | null
}

/**
 * Tableau des éléments importés, hors tâches et séries qui ont une colonne
 * (elles prennent le tableau de leur colonne, cf. stageBoardIds). Dans un
 * fichier antérieur aux tableaux, tout rejoint le tableau par défaut. Sinon,
 * une colonne garde son tableau, ou prend le premier si elle n'en dit rien, et
 * une tâche archivée ou une série sans colonne garde le sien s'il est dans le
 * fichier, et n'en a plus sinon.
 *
 * @param boards Tableaux écrits (cf. importedBoards), `null` pour un fichier antérieur aux tableaux
 * @param firstBoardId Premier tableau écrit, ou tableau par défaut créé pour l'import
 */
export function boardPlacement(boards: readonly ImportedBoard[] | null, firstBoardId: number): BoardPlacement {
  if (boards === null) return { stage: () => firstBoardId, kept: () => firstBoardId }

  const boardIds = new Set(boards.map((board) => board.id))
  return {
    stage: (boardId) => boardId ?? firstBoardId,
    kept: (boardId) => (boardId != null && boardIds.has(boardId) ? boardId : null),
  }
}

/** Document d'une tâche, tel qu'exporté : son contenu est désigné par son empreinte. */
export interface ExportedDocument {
  name: string
  size: number
  sha256: string
  createdAt?: string
}

/** Document prêt à écrire, nom nettoyé et taille lue sur le disque. */
export interface ImportedDocument {
  name: string
  size: number
  sha256: string
  createdAt?: string
}

/**
 * Documents d'une tâche importée, prêts à écrire. Un document dont le contenu
 * n'est pas dans le dossier des documents (export .json seul, archive
 * incomplète) n'est pas recréé, et signalé. Le nom est nettoyé comme à l'ajout,
 * et rendu unique dans la tâche ; la taille est celle du fichier, pas celle
 * annoncée. Les limites réglées ne s'appliquent pas : un import ne perd jamais
 * un document.
 *
 * @param taskId Id de la tâche dans le fichier
 * @param documents Documents lus dans le fichier, absents d'un export antérieur aux documents
 * @param fileSizes Taille des contenus présents dans le dossier, par empreinte
 * @returns Les documents et les anomalies à signaler
 */
export function importedTaskDocuments(
  taskId: number,
  documents: readonly ExportedDocument[] | undefined,
  fileSizes: ReadonlyMap<string, number>,
): { rows: ImportedDocument[]; problems: ImportProblem[] } {
  const rows: ImportedDocument[] = []
  const problems: ImportProblem[] = []

  for (const exported of documents ?? []) {
    const size = fileSizes.get(exported.sha256)
    if (size === undefined) {
      problems.push({ code: 'documentFileMissing', params: { id: taskId, name: exported.name } })
      continue
    }

    const taken = rows.map((row) => row.name)
    const name = uniqueDocumentName(sanitizeDocumentName(exported.name) ?? IMPORTED_DOCUMENT_NAME, taken)
    rows.push({ name, size, sha256: exported.sha256, createdAt: exported.createdAt })
  }
  return { rows, problems }
}

/** Note lue dans un fichier d'export (cf. GET /data/export). */
export interface ExportedNote {
  id: number
  title: string
  content?: string
  isPinned?: boolean
  createdAt?: string
  updatedAt?: string
}

/** Note prête à être recréée, son id conservé pour les mentions. */
export interface ImportedNote {
  id: number
  title: string
  content: string
  isPinned: boolean
  createdAt?: string
  updatedAt?: string
}

/**
 * Notes d'un fichier d'export, titre nettoyé et titre comme contenu ramenés
 * aux limites de la saisie (un fichier un peu trop gros ne fait pas refuser
 * l'import). Les ids sont gardés : les mentions des textes importés les désignent.
 *
 * @param notes Notes lues dans le fichier, absentes d'un export antérieur aux notes
 */
export function importedNotes(notes: readonly ExportedNote[] | undefined): ImportedNote[] {
  return (notes ?? []).map((note) => ({
    id: note.id,
    title: truncateText(note.title.replaceAll(/[\r\n]+/g, ' ').trim(), NOTE_TITLE_MAX_LENGTH),
    content: truncateText(note.content ?? '', NOTE_CONTENT_MAX_LENGTH),
    isPinned: note.isPinned ?? false,
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
  }))
}

/** Filtre enregistré, tel qu'exporté. */
export interface ExportedSavedFilter {
  name: string
  position?: number
  criteria: { query?: string; tagIds?: number[]; statuses?: string[]; priorities?: string[] }
}

/** Filtre enregistré prêt à écrire, états et priorités au format de la base. */
export interface ImportedSavedFilter {
  name: string
  nameKey: string
  position: number
  query: string
  statuses: string
  priorities: string
  tagIds: number[]
}

/**
 * Filtres enregistrés à écrire, à partir de ceux du fichier. Ils gardent
 * l'ordre de leur `position` et sont renumérotés à partir de 0. Un critère
 * inconnu (tag absent du fichier, état ou priorité d'une autre version) est
 * retiré sans refuser le fichier. Un filtre dont le nom, casse mise à part,
 * est déjà pris par un filtre précédent n'est pas recréé, et signalé.
 *
 * @param filters Filtres lus dans le fichier, absents d'un export antérieur à ces filtres
 * @param knownTagIds Ids des tags du fichier, conservés par l'import
 * @returns Les filtres à écrire et les anomalies corrigées
 */
export function planSavedFilterImport(
  filters: readonly ExportedSavedFilter[] | undefined,
  knownTagIds: readonly number[],
): { filters: ImportedSavedFilter[]; problems: ImportProblem[] } {
  const tagIds = new Set(knownTagIds)
  // Tri stable, l'ordre du fichier départage deux positions égales
  const ordered = [...(filters ?? [])].sort(
    (a, b) => (a.position ?? Number.MAX_SAFE_INTEGER) - (b.position ?? Number.MAX_SAFE_INTEGER),
  )

  const planned: ImportedSavedFilter[] = []
  const problems: ImportProblem[] = []
  const takenKeys = new Set<string>()

  for (const { name: rawName, criteria } of ordered) {
    const name = rawName.trim()
    const nameKey = savedFilterKey(name)
    if (takenKeys.has(nameKey)) {
      problems.push({ code: 'duplicateSavedFilterName', params: { name } })
      continue
    }
    takenKeys.add(nameKey)

    planned.push({
      name,
      nameKey,
      position: planned.length,
      query: truncateText((criteria.query ?? '').trim(), SAVED_FILTER_QUERY_MAX_LENGTH),
      statuses: knownStatuses(criteria.statuses ?? []).join(','),
      priorities: knownPriorities(criteria.priorities ?? []).join(','),
      tagIds: [...new Set(criteria.tagIds ?? [])].filter((id) => tagIds.has(id)),
    })
  }

  return { filters: planned, problems }
}
