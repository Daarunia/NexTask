import type { FastifyInstance } from 'fastify'
import Logger from '../../logger.js'
import { prisma } from '../prismaClient.js'
import type { Prisma } from '../../prisma/generated/prisma/client.js'
import { tagKey } from '../helpers/tag.helper.js'
import { documentFileSizes, releaseDocumentFiles } from '../../database/documentStore.js'
import { APP_VERSION } from '../../../main/constants.js'
import {
  type DataCounts,
  EXPORT_FORMAT,
  EXPORT_VERSION,
  IMPORT_MAX_BYTES,
  type ImportProblem,
} from '../../shared/data.constants.js'
import { SHA256_PATTERN } from '../../shared/document.constants.js'
import { t, translate } from '../../../main/i18n.js'
import { boardKey } from '../../shared/board.helper.js'
import { savedFilterInclude, toSavedFilter } from '../helpers/savedFilter.helper.js'
import { savedFilterNameSchema } from '../schemas/savedFilterSchema.js'
import { BOARD_NAME_MAX_LENGTH } from '../../shared/board.constants.js'
import { POSITION_ORDER, stageBoardIds } from '../helpers/board.helper.js'
import { exportedRecurrenceSchema } from '../schemas/recurrenceSchema.js'
import { taskDueDateSchema, taskPrioritySchema } from '../schemas/taskSchema.js'
import { DEFAULT_TASK_PRIORITY, type TaskPriority } from '../../shared/task.constants.js'
import { normalizeImportedSeries, seriesChecklistTexts } from '../helpers/recurrence.helper.js'
import { templateInclude, templateWhere } from '../helpers/checklist.helper.js'
import {
  boardPlacement,
  type ExportedBoard,
  type ExportedChecklistItem,
  type ExportedChecklistTemplate,
  type ExportedDocument,
  findBoardProblem,
  firstDuplicate,
  importedBoards,
  importedSeriesChecklist,
  importedTaskChecklist,
  importedNotes,
  planSavedFilterImport,
  type ExportedSavedFilter,
  importedTaskDocuments,
  paletteColor,
  planTemplateImport,
} from '../helpers/dataImport.helper.js'

// Date optionnelle d'un export (null = absente)
const nullableDate = { type: ['string', 'null'], format: 'date-time' }

/**
 * Tableau exporté. Le nom est borné comme à la saisie, un export de l'app ne
 * dépasse jamais la limite.
 */
const exportedBoardSchema = {
  type: 'object',
  properties: {
    id: { type: 'integer' },
    name: { type: 'string', pattern: String.raw`\S`, maxLength: BOARD_NAME_MAX_LENGTH },
    // nom de couleur de la palette des tags (ex. "sky"), null sans couleur
    color: { type: ['string', 'null'] },
    position: { type: 'integer' },
    createdAt: { type: 'string', format: 'date-time' },
  },
  required: ['id', 'name', 'position'],
}

/** Colonne exportée. */
const exportedStageSchema = {
  type: 'object',
  properties: {
    id: { type: 'integer' },
    name: { type: 'string' },
    position: { type: 'integer' },
    // Couleur facultative : un export antérieur aux couleurs de colonne reste importable
    color: { type: ['string', 'null'] },
    // Tableau de la colonne, absent des exports antérieurs aux tableaux
    boardId: { type: 'integer' },
  },
  required: ['id', 'name', 'position'],
}

/** Tag exporté. */
const exportedTagSchema = {
  type: 'object',
  properties: {
    id: { type: 'integer' },
    name: { type: 'string', pattern: String.raw`\S` },
    // nom de couleur de la palette (ex. "sky")
    color: { type: 'string' },
    createdAt: { type: 'string', format: 'date-time' },
  },
  required: ['id', 'name', 'color'],
}

/**
 * Point de la checklist d'une tâche exporté. Pas de limite de longueur ici,
 * un texte trop long est raccourci à l'import plutôt que de refuser le fichier.
 */
const exportedChecklistItemSchema = {
  type: 'object',
  properties: {
    text: { type: 'string' },
    isChecked: { type: 'boolean' },
    checkedAt: nullableDate,
  },
  required: ['text'],
}

/**
 * Modèle de checklist exporté, ses points réduits à leurs textes (jamais
 * cochés). Comme pour les points, ni le nom ni les textes ne sont bornés ici.
 */
const exportedChecklistTemplateSchema = {
  type: 'object',
  properties: {
    name: { type: 'string', pattern: String.raw`\S` },
    position: { type: 'integer' },
    items: { type: 'array', items: { type: 'string' } },
  },
  required: ['name'],
}

/**
 * Document d'une tâche exporté, son contenu désigné par son empreinte (dans
 * l'archive d'export, cf. EXPORT_ARCHIVE_DOCUMENTS). Le nom n'est pas borné :
 * il est nettoyé à l'import, comme à l'ajout.
 */
const exportedDocumentSchema = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    size: { type: 'integer', minimum: 0 },
    sha256: { type: 'string', pattern: SHA256_PATTERN },
    createdAt: { type: 'string', format: 'date-time' },
  },
  required: ['name', 'size', 'sha256'],
}

/**
 * Note exportée, son id conservé : les mentions `[Titre](note:<id>)` des
 * descriptions et des contenus le désignent. Titre et contenu ne sont pas
 * bornés ici, ils sont ramenés aux limites à l'import.
 */
const exportedNoteSchema = {
  type: 'object',
  properties: {
    id: { type: 'integer' },
    title: { type: 'string', pattern: String.raw`\S` },
    content: { type: 'string' },
    isPinned: { type: 'boolean' },
    createdAt: { type: 'string', format: 'date-time' },
    updatedAt: { type: 'string', format: 'date-time' },
  },
  required: ['id', 'title'],
}

/**
 * Filtre enregistré exporté, ses tags désignés par leur id. Les états et les
 * priorités ne sont pas contrôlés ici, une valeur inconnue est retirée à l'import.
 */
const exportedSavedFilterSchema = {
  type: 'object',
  properties: {
    name: savedFilterNameSchema,
    position: { type: 'integer' },
    criteria: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        tagIds: { type: 'array', items: { type: 'integer' } },
        statuses: { type: 'array', items: { type: 'string' } },
        priorities: { type: 'array', items: { type: 'string' } },
      },
    },
  },
  required: ['name', 'criteria'],
}

/** Tâche exportée, archivée ou non, ses tags désignés par leur id. */
const exportedTaskSchema = {
  type: 'object',
  properties: {
    id: { type: 'integer' },
    title: { type: 'string' },
    description: { type: 'string' },
    version: { type: 'string' },
    // Absente des exports antérieurs aux priorités (aucune à l'import)
    priority: taskPrioritySchema,
    position: { type: 'integer' },
    isHistorized: { type: 'boolean' },
    historizationDate: nullableDate,
    // null pour une tâche archivée (détachée de sa colonne)
    stageId: { type: ['integer', 'null'] },
    // Tableau de la tâche, absent des exports antérieurs aux tableaux. Ignoré à l'import
    // pour une tâche active, qui prend le tableau de sa colonne
    boardId: { type: ['integer', 'null'] },
    startDate: nullableDate,
    // Échéance, absente des exports antérieurs aux échéances (aucune à l'import)
    dueDate: taskDueDateSchema,
    notifiedAt: nullableDate,
    // Rappel reporté, absent des exports antérieurs aux reports
    remindAt: nullableDate,
    createdAt: { type: 'string', format: 'date-time' },
    updatedAt: { type: 'string', format: 'date-time' },
    tagIds: { type: 'array', items: { type: 'integer' } },
    // Série dont la tâche est une occurrence (absente des exports antérieurs aux séries)
    recurrenceId: { type: ['integer', 'null'] },
    occurrenceDate: nullableDate,
    // Points de la checklist dans l'ordre, absents des exports antérieurs aux checklists
    checklistItems: { type: 'array', items: exportedChecklistItemSchema },
    // Documents dans l'ordre d'ajout, absents des exports antérieurs aux documents
    documents: { type: 'array', items: exportedDocumentSchema },
  },
  required: ['id', 'title', 'description', 'version', 'position', 'isHistorized', 'stageId', 'tagIds'],
}

/**
 * Fichier d'export complet. Format et version sont contrôlés par la route
 * d'import elle-même, pour un message d'erreur explicite.
 */
const exportSchema = {
  type: 'object',
  properties: {
    format: { type: 'string' },
    version: { type: 'integer' },
    appVersion: { type: 'string' },
    exportedAt: { type: 'string', format: 'date-time' },
    // Tableaux, facultatifs : un export antérieur aux tableaux reste importable
    boards: { type: 'array', items: exportedBoardSchema },
    stages: { type: 'array', items: exportedStageSchema },
    tags: { type: 'array', items: exportedTagSchema },
    tasks: { type: 'array', items: exportedTaskSchema },
    // Séries récurrentes, facultatives : un export antérieur aux séries reste importable
    recurrences: { type: 'array', items: exportedRecurrenceSchema },
    // Modèles de checklist, facultatifs : un export antérieur aux checklists reste importable
    checklistTemplates: { type: 'array', items: exportedChecklistTemplateSchema },
    // Notes, facultatives : un export antérieur aux notes reste importable
    notes: { type: 'array', items: exportedNoteSchema },
    // Filtres enregistrés, facultatifs : un export antérieur à ces filtres reste importable
    savedFilters: { type: 'array', items: exportedSavedFilterSchema },
  },
  required: ['format', 'version', 'stages', 'tags', 'tasks'],
}

/** Motif de refus ou anomalie d'un import (cf. ImportProblem). */
const importProblemSchema = {
  type: 'object',
  properties: {
    code: { type: 'string' },
    params: { type: 'object', additionalProperties: { type: ['string', 'number'] } },
  },
}

/** Nombre d'éléments importés, et anomalies corrigées en chemin. */
const countsSchema = {
  type: 'object',
  properties: {
    // Tableaux du fichier, ou tableau par défaut créé pour un fichier qui n'en a pas
    boards: { type: 'integer' },
    stages: { type: 'integer' },
    tags: { type: 'integer' },
    tasks: { type: 'integer' },
    // Modèles réellement créés, sans ceux du fichier dont le nom était déjà pris
    checklistTemplates: { type: 'integer' },
    // Documents recréés, sans ceux dont le contenu manquait
    documents: { type: 'integer' },
    notes: { type: 'integer' },
    // Textes raccourcis, points en trop, modèles en double, importés quand même une fois corrigés
    warnings: { type: 'array', items: importProblemSchema },
  },
}

/**
 * Fichier refusé : même forme que les erreurs de validation de Fastify, le
 * détail étant dans `message` (en français), et le motif à traduire dans
 * `problem` pour un refus après validation de la structure.
 */
const importErrorSchema = {
  type: 'object',
  properties: {
    statusCode: { type: 'integer' },
    code: { type: 'string' },
    error: { type: 'string' },
    message: { type: 'string' },
    problem: importProblemSchema,
  },
}

/**
 * Tableau par défaut d'un import qui n'apporte aucun tableau (fichier
 * antérieur aux tableaux, ou sans colonne ni tableau), créé sous le nom par
 * défaut de la langue de l'interface, l'app exigeant toujours au moins un
 * tableau.
 * @param tx Client Prisma de la transaction d'import, tableaux déjà supprimés
 */
async function createDefaultBoard(tx: Prisma.TransactionClient): Promise<number> {
  const name = t('boards.defaultName')
  const created = await tx.board.create({ data: { name, nameKey: boardKey(name), position: 0 }, select: { id: true } })
  Logger.info(`Tableau par défaut « ${name} » créé pour l'import, le fichier n'apporte aucun tableau`)
  return created.id
}

/** Fichier d'import, une fois validé par Fastify. */
interface DataImportBody {
  format: string
  version: number
  boards?: ExportedBoard[]
  stages: { id: number; name: string; position: number; color?: string | null; boardId?: number }[]
  tags: { id: number; name: string; color: string; createdAt?: string }[]
  tasks: {
    id: number
    title: string
    description: string
    version: string
    priority?: TaskPriority
    position: number
    isHistorized: boolean
    historizationDate?: string | null
    stageId: number | null
    boardId?: number | null
    startDate?: string | null
    dueDate?: string | null
    notifiedAt?: string | null
    remindAt?: string | null
    createdAt?: string
    updatedAt?: string
    tagIds: number[]
    recurrenceId?: number | null
    occurrenceDate?: string | null
    checklistItems?: ExportedChecklistItem[]
    documents?: ExportedDocument[]
  }[]
  recurrences?: {
    id: number
    frequency: string
    interval: number
    weekdays?: string | null
    monthlyMode?: string | null
    time: string
    startsAt: string
    endType: string
    endsOn?: string | null
    maxCount?: number | null
    generatedCount?: number
    skipIfPending?: boolean
    anchor?: string
    leadDays?: number
    status: string
    nextRunAt?: string | null
    title: string
    description: string
    version: string
    priority?: TaskPriority
    dueOffsetDays?: number | null
    stageId?: number | null
    boardId?: number | null
    createdAt?: string
    updatedAt?: string
    tagIds?: number[]
    checklistItems?: string[]
  }[]
  checklistTemplates?: ExportedChecklistTemplate[]
  notes?: {
    id: number
    title: string
    content?: string
    isPinned?: boolean
    createdAt?: string
    updatedAt?: string
  }[]
  savedFilters?: ExportedSavedFilter[]
}

/**
 * Premier id (ou nom de tag) en double dans le fichier.
 *
 * @param data Fichier reçu
 * @returns Le motif du refus, ou `null` sans doublon
 */
function findDuplicateProblem(data: DataImportBody): ImportProblem | null {
  const duplicateStage = firstDuplicate(data.stages.map((stage) => stage.id))
  if (duplicateStage !== undefined) return { code: 'duplicateStage', params: { id: duplicateStage } }

  const duplicateTag = firstDuplicate(data.tags.map((tag) => tag.id))
  if (duplicateTag !== undefined) return { code: 'duplicateTag', params: { id: duplicateTag } }

  const duplicateName = firstDuplicate(data.tags.map((tag) => tagKey(tag.name.trim())))
  if (duplicateName !== undefined) return { code: 'duplicateTagName', params: { name: duplicateName } }

  const duplicateTask = firstDuplicate(data.tasks.map((task) => task.id))
  if (duplicateTask !== undefined) return { code: 'duplicateTask', params: { id: duplicateTask } }

  const duplicateRecurrence = firstDuplicate((data.recurrences ?? []).map((recurrence) => recurrence.id))
  if (duplicateRecurrence !== undefined) return { code: 'duplicateRecurrence', params: { id: duplicateRecurrence } }

  const duplicateNote = firstDuplicate((data.notes ?? []).map((note) => note.id))
  if (duplicateNote !== undefined) return { code: 'duplicateNote', params: { id: duplicateNote } }

  return null
}

/**
 * Première référence d'une série ou d'une tâche vers une colonne, un tag ou
 * une série absents du fichier.
 *
 * @param data Fichier reçu
 * @returns Le motif du refus, ou `null` si toutes les références sont connues
 */
function findReferenceProblem(data: DataImportBody): ImportProblem | null {
  const recurrences = data.recurrences ?? []
  const stageIds = new Set(data.stages.map((stage) => stage.id))
  const tagIds = new Set(data.tags.map((tag) => tag.id))
  const recurrenceIds = new Set(recurrences.map((recurrence) => recurrence.id))

  for (const recurrence of recurrences) {
    if (recurrence.stageId != null && !stageIds.has(recurrence.stageId)) {
      return { code: 'recurrenceUnknownStage', params: { id: recurrence.id, ref: recurrence.stageId } }
    }
    const unknownTag = (recurrence.tagIds ?? []).find((id) => !tagIds.has(id))
    if (unknownTag !== undefined)
      return { code: 'recurrenceUnknownTag', params: { id: recurrence.id, ref: unknownTag } }
  }

  for (const task of data.tasks) {
    if (task.stageId !== null && !stageIds.has(task.stageId)) {
      return { code: 'taskUnknownStage', params: { id: task.id, ref: task.stageId } }
    }
    const unknownTag = task.tagIds.find((id) => !tagIds.has(id))
    if (unknownTag !== undefined) return { code: 'taskUnknownTag', params: { id: task.id, ref: unknownTag } }
    if (task.recurrenceId != null && !recurrenceIds.has(task.recurrenceId)) {
      return { code: 'taskUnknownRecurrence', params: { id: task.id, ref: task.recurrenceId } }
    }
  }

  return null
}

/**
 * Contrôle du fichier au-delà de sa structure (déjà validée par le schéma) :
 * format, version, ids uniques, noms de tags uniques sans tenir compte de la
 * casse, tableaux (cf. findBoardProblem), références des tâches et des séries
 * vers des colonnes, des tags et des séries du fichier, et une seule
 * occurrence par date dans chaque série.
 *
 * @param data Fichier reçu
 * @returns Le motif du refus, ou `null` si le fichier est importable
 */
function findImportProblem(data: DataImportBody): ImportProblem | null {
  if (data.format !== EXPORT_FORMAT) return { code: 'notAnExport', params: {} }
  if (data.version !== EXPORT_VERSION) {
    return { code: 'unsupportedVersion', params: { version: data.version, expected: EXPORT_VERSION } }
  }

  const problem = findDuplicateProblem(data) ?? findBoardProblem(data) ?? findReferenceProblem(data)
  if (problem) return problem

  // Une seule occurrence par date dans chaque série (contrainte d'unicité en base)
  const occurrences = data.tasks
    .filter((task) => task.recurrenceId != null && task.occurrenceDate)
    .map((task) => `${task.recurrenceId}|${new Date(task.occurrenceDate as string).getTime()}`)
  const duplicateOccurrence = firstDuplicate(occurrences)
  if (duplicateOccurrence !== undefined) {
    return { code: 'duplicateOccurrence', params: { id: duplicateOccurrence.split('|')[0] } }
  }

  return null
}

/**
 * Réponse d'un fichier refusé, journalisé : message en français pour les
 * journaux, motif traduit par le main pour l'affichage.
 *
 * @param problem Motif du refus
 */
function importRefusal(problem: ImportProblem) {
  const message = translate('fr', `importProblems.${problem.code}`, problem.params)
  Logger.warn(`Import refusé : ${message}`)
  return { statusCode: 400, error: 'Bad Request', message, problem }
}

/**
 * Plugin de routes Fastify pour l'export et l'import de toutes les données
 * (tableaux, colonnes, tâches archivées comprises et leurs checklists, tags, séries
 * récurrentes, modèles de checklist). Les paramètres de l'app n'en font pas
 * partie.
 *
 * Appelées par le main (boîtes de dialogue d'enregistrement et d'ouverture,
 * cf. system/dataTransfer) et directement par les tests E2E :
 * - GET  /data/export  → Renvoie toutes les données au format d'export
 * - POST /data/import/check → Contrôle un export, sans rien modifier
 * - POST /data/import  → Remplace toutes les données par celles d'un export
 *
 * @param fastify Instance de Fastify
 */
export default async function dataRoutes(fastify: FastifyInstance) {
  /**
   * GET /data/export
   *
   * Renvoie tous les tableaux (dans leur ordre), toutes les colonnes avec leur
   * tableau, tous les tags, toutes les tâches (archivées comprises, tableau
   * compris, tags désignés par leur id, points de checklist avec leur état
   * coché), toutes les séries récurrentes (règle, état, tableau et modèle des
   * occurrences, textes des points compris) et tous les modèles de checklist
   * (nom, position, textes des points), avec l'identifiant et la version du
   * format. Les ids sont conservés, l'import les reprend tels quels, sauf ceux
   * des checklists et de leurs points, recréés à l'import. Les documents des
   * tâches n'y sont décrits que par leur nom, leur taille et leur empreinte :
   * leurs contenus sont ajoutés par le main dans l'archive d'export, lus via
   * GET /documents/files/:sha256.
   *
   * @returns {Promise<Object>} Données au format d'export
   */
  fastify.get(
    '/data/export',
    {
      schema: {
        description:
          'Exporte tous les tableaux, colonnes, tâches (archivées comprises, checklists comprises), tags, séries récurrentes et modèles de checklist',
        tags: ['Data'],
        response: { 200: exportSchema },
      },
    },
    async () => {
      // Lecture groupée, pour un instantané cohérent de toutes les tables
      const [boards, stages, tags, tasks, recurrences, templates, notes, savedFilters] = await prisma.$transaction([
        prisma.board.findMany({
          select: { id: true, name: true, color: true, position: true, createdAt: true },
          orderBy: POSITION_ORDER,
        }),
        prisma.stage.findMany({
          select: { id: true, name: true, position: true, color: true, boardId: true },
          orderBy: [{ position: 'asc' }, { id: 'asc' }],
        }),
        prisma.tag.findMany({ select: { id: true, name: true, color: true, createdAt: true }, orderBy: { id: 'asc' } }),
        prisma.task.findMany({
          include: {
            tags: { select: { id: true } },
            checklist: { include: { items: { orderBy: { position: 'asc' } } } },
            documents: { select: { name: true, size: true, sha256: true, createdAt: true }, orderBy: { id: 'asc' } },
          },
          orderBy: { id: 'asc' },
        }),
        prisma.recurrence.findMany({ include: { tags: { select: { id: true } } }, orderBy: { id: 'asc' } }),
        prisma.checklist.findMany({
          where: templateWhere,
          include: templateInclude,
          orderBy: [{ position: 'asc' }, { id: 'asc' }],
        }),
        prisma.note.findMany({ orderBy: { id: 'asc' } }),
        prisma.savedFilter.findMany({ include: savedFilterInclude, orderBy: POSITION_ORDER }),
      ])

      Logger.info(
        `Export : ${boards.length} tableau(x), ${stages.length} colonne(s), ${tags.length} tag(s), ${tasks.length} tâche(s), ${recurrences.length} série(s), ${templates.length} modèle(s) de checklist, ${notes.length} note(s), ${savedFilters.length} filtre(s) enregistré(s)`,
      )

      return {
        format: EXPORT_FORMAT,
        version: EXPORT_VERSION,
        appVersion: APP_VERSION,
        exportedAt: new Date(),
        boards,
        stages,
        tags,
        tasks: tasks.map(({ tags: taskTags, checklist, ...task }) => ({
          ...task,
          tagIds: taskTags.map((tag) => tag.id).sort((a, b) => a - b),
          checklistItems: (checklist?.items ?? []).map(({ text, isChecked, checkedAt }) => ({
            text,
            isChecked,
            checkedAt,
          })),
        })),
        recurrences: recurrences.map(({ tags: recurrenceTags, ...recurrence }) => ({
          ...recurrence,
          tagIds: recurrenceTags.map((tag) => tag.id).sort((a, b) => a - b),
          // Valeur illisible en base exportée comme une liste vide, le schéma attend des textes
          checklistItems: seriesChecklistTexts(recurrence),
        })),
        checklistTemplates: templates.map((template) => ({
          name: template.name,
          position: template.position,
          items: template.items.map((item) => item.text),
        })),
        notes,
        savedFilters: savedFilters.map((filter) => {
          const { name, position, criteria } = toSavedFilter(filter)
          return { name, position, criteria }
        }),
      }
    },
  )

  /**
   * POST /data/import/check
   *
   * Contrôle un fichier comme POST /data/import (structure, format, version,
   * cohérence des références), sans rien écrire. L'import d'une archive le
   * demande avant de déposer les contenus de ses documents : une archive
   * refusée ne copie rien pour rien.
   *
   * @param {Object} req - Requête Fastify
   * @param {Object} req.body - Fichier d'export (cf. GET /data/export)
   * @param {import('fastify').FastifyReply} reply - Réponse Fastify
   * @returns {Promise<{message: string}>} Confirmation, 400 si l'import serait refusé (détail dans `message`)
   */
  fastify.post(
    '/data/import/check',
    {
      bodyLimit: IMPORT_MAX_BYTES,
      schema: {
        description: 'Contrôle un export avant son import, sans rien modifier',
        tags: ['Data'],
        body: exportSchema,
        response: {
          200: { type: 'object', properties: { message: { type: 'string' } } },
          400: importErrorSchema,
        },
      },
    },
    async (req, reply) => {
      const problem = findImportProblem(req.body as DataImportBody)
      if (problem) {
        reply.code(400)
        return importRefusal(problem)
      }
      return { message: 'Fichier importable' }
    },
  )

  /**
   * POST /data/import
   *
   * Remplace tous les tableaux, colonnes, tâches, tags, séries et modèles de
   * checklist par ceux d'un export. Les tâches et séries qui ont une colonne
   * prennent le tableau de cette colonne, jamais celui lu dans le fichier
   * (règle d'or). Sans clé `boards` (fichier antérieur aux tableaux), tout
   * rejoint un tableau par défaut, créé aussi pour un fichier sans colonne ni
   * tableau (cf. boardPlacement). Sans clé `recurrences`, la base n'a plus aucune
   * série ; sans `anchor`, une série suit le calendrier ;
   * sans `priority`, une tâche ou une série n'a pas de priorité ; sans `dueDate`
   * ni `dueOffsetDays`, pas d'échéance ; sans
   * `checklistTemplates` ni `checklistItems`, ni modèle ni checklist). Les
   * checklists sont ramenées aux limites partagées et un modèle dont le nom
   * est déjà pris par un modèle précédent du fichier n'est pas recréé, ces
   * corrections étant renvoyées dans `warnings` (cf. dataImport.helper). Un
   * document n'est recréé que si son contenu est dans le dossier des documents
   * (déposé avant par PUT /documents/files/:sha256, ou déjà présent), sinon il
   * est signalé dans `warnings`. Un filtre enregistré perd ses critères inconnus
   * (cf. planSavedFilterImport), sans clé `savedFilters` il n'y en a plus aucun. La
   * prochaine date et l'état des séries sont
   * remis en cohérence avec leurs occurrences (cf. normalizeImportedSeries). Le
   * fichier est entièrement contrôlé avant toute écriture (structure, format,
   * version, cohérence des références), puis l'import se fait dans une seule
   * transaction : un fichier refusé ou une erreur en cours de route ne
   * modifient rien.
   *
   * @param {Object} req - Requête Fastify
   * @param {Object} req.body - Fichier d'export (cf. GET /data/export)
   * @param {import('fastify').FastifyReply} reply - Réponse Fastify
   * @returns {Promise<Object>} Nombre de tableaux, colonnes, tags, tâches et modèles importés et anomalies
   *   corrigées, 400 si le fichier est refusé (détail dans `message`), 500 si l'écriture échoue
   */
  fastify.post(
    '/data/import',
    {
      // Fastify limite les corps à 1 Mo par défaut
      bodyLimit: IMPORT_MAX_BYTES,
      schema: {
        description:
          'Remplace toutes les données par celles d’un export (tableaux, colonnes, tâches, tags, séries, modèles de checklist)',
        tags: ['Data'],
        body: exportSchema,
        response: {
          200: countsSchema,
          400: importErrorSchema,
          500: importErrorSchema,
        },
      },
    },
    async (req, reply) => {
      const data = req.body as DataImportBody

      const problem = findImportProblem(data)
      if (problem) {
        reply.code(400)
        return importRefusal(problem)
      }

      // Corrections des checklists, prévues avant toute écriture
      const templatePlan = planTemplateImport(data.checklistTemplates)
      const savedFilterPlan = planSavedFilterImport(
        data.savedFilters,
        data.tags.map((tag) => tag.id),
      )
      const seriesChecklists = (data.recurrences ?? []).map((recurrence) =>
        importedSeriesChecklist(recurrence.id, recurrence.checklistItems),
      )
      const taskChecklists = data.tasks.map((task) => importedTaskChecklist(task.id, task.checklistItems))
      // Contenus déjà déposés (PUT /documents/files/:sha256) ou déjà présents dans le dossier
      const fileSizes = await documentFileSizes(
        data.tasks.flatMap((task) => (task.documents ?? []).map((document) => document.sha256)),
      )
      const taskDocuments = data.tasks.map((task) => importedTaskDocuments(task.id, task.documents, fileSizes))
      const boards = importedBoards(data.boards)
      let boardCount = 0
      const warnings: ImportProblem[] = [
        ...templatePlan.problems,
        ...savedFilterPlan.problems,
        ...seriesChecklists.flatMap(({ problem }) => (problem ? [problem] : [])),
        ...taskChecklists.flatMap(({ problem }) => (problem ? [problem] : [])),
        ...taskDocuments.flatMap(({ problems }) => problems),
      ]

      // Empreintes des documents remplacés, lues avant que la cascade n'emporte leurs lignes
      const previousDocuments = await prisma.document.findMany({ distinct: ['sha256'], select: { sha256: true } })

      try {
        // Ordre des suppressions : les tâches référencent les séries et les
        // colonnes, les séries les colonnes, les colonnes les tableaux (clés
        // étrangères), leurs liens avec les tags partent en cascade. Toutes les
        // checklists d'abord, modèles compris, leurs points partant en cascade
        await prisma.$transaction(
          async (tx) => {
            await tx.checklist.deleteMany()
            await tx.task.deleteMany()
            await tx.recurrence.deleteMany()
            await tx.savedFilter.deleteMany()
            await tx.tag.deleteMany()
            await tx.stage.deleteMany()
            await tx.board.deleteMany()
            await tx.note.deleteMany()

            // Tableaux du fichier, sinon un tableau par défaut
            let firstBoardId: number
            if (boards && boards.length > 0) {
              await tx.board.createMany({ data: boards })
              firstBoardId = boards[0].id
              boardCount = boards.length
            } else {
              firstBoardId = await createDefaultBoard(tx)
              boardCount = 1
            }
            const placement = boardPlacement(boards, firstBoardId)

            // Champs repris un par un : une propriété inconnue du fichier n'atteint pas Prisma
            await tx.stage.createMany({
              data: data.stages.map(({ id, name, position, color, boardId }) => ({
                id,
                name,
                position,
                color: paletteColor(color),
                boardId: placement.stage(boardId),
              })),
            })
            // Tableau d'une tâche ou d'une série qui a une colonne, lu en base (règle d'or)
            const boardOfStage = await stageBoardIds(tx)
            const boardOf = (item: { stageId?: number | null; boardId?: number | null }) =>
              item.stageId == null ? placement.kept(item.boardId) : (boardOfStage.get(item.stageId) as number)
            await tx.tag.createMany({
              data: data.tags.map((tag) => {
                const name = tag.name.trim()
                return { id: tag.id, name, nameKey: tagKey(name), color: tag.color, createdAt: tag.createdAt }
              }),
            })

            for (const template of templatePlan.templates) {
              await tx.checklist.create({
                data: {
                  name: template.name,
                  nameKey: template.nameKey,
                  position: template.position,
                  items: {
                    create: template.items.map((text, position) => ({
                      text,
                      position,
                      isChecked: false,
                      checkedAt: null,
                    })),
                  },
                },
              })
            }

            // Séries avant les tâches, qui les référencent
            for (const [index, recurrence] of (data.recurrences ?? []).entries()) {
              await tx.recurrence.create({
                data: {
                  id: recurrence.id,
                  frequency: recurrence.frequency,
                  interval: recurrence.interval,
                  weekdays: recurrence.weekdays,
                  monthlyMode: recurrence.monthlyMode,
                  time: recurrence.time,
                  startsAt: recurrence.startsAt,
                  endType: recurrence.endType,
                  endsOn: recurrence.endsOn,
                  maxCount: recurrence.maxCount,
                  generatedCount: recurrence.generatedCount,
                  skipIfPending: recurrence.skipIfPending,
                  anchor: recurrence.anchor ?? 'schedule',
                  leadDays: recurrence.leadDays ?? 0,
                  status: recurrence.status,
                  nextRunAt: recurrence.nextRunAt,
                  title: recurrence.title,
                  description: recurrence.description,
                  version: recurrence.version,
                  priority: recurrence.priority ?? DEFAULT_TASK_PRIORITY,
                  dueOffsetDays: recurrence.dueOffsetDays,
                  stageId: recurrence.stageId,
                  boardId: boardOf(recurrence),
                  createdAt: recurrence.createdAt,
                  updatedAt: recurrence.updatedAt,
                  checklistItems: seriesChecklists[index].texts,
                  tags: { connect: (recurrence.tagIds ?? []).map((id) => ({ id })) },
                },
              })
            }

            for (const [index, task] of data.tasks.entries()) {
              const { rows } = taskChecklists[index]
              const documents = taskDocuments[index].rows
              await tx.task.create({
                data: {
                  id: task.id,
                  title: task.title,
                  description: task.description,
                  version: task.version,
                  priority: task.priority ?? DEFAULT_TASK_PRIORITY,
                  position: task.position,
                  isHistorized: task.isHistorized,
                  historizationDate: task.historizationDate,
                  stageId: task.stageId,
                  boardId: boardOf(task),
                  startDate: task.startDate,
                  dueDate: task.dueDate,
                  notifiedAt: task.notifiedAt,
                  remindAt: task.remindAt,
                  createdAt: task.createdAt,
                  updatedAt: task.updatedAt,
                  recurrenceId: task.recurrenceId,
                  occurrenceDate: task.occurrenceDate,
                  tags: { connect: task.tagIds.map((id) => ({ id })) },
                  // Pas de checklist sans point, comme à l'enregistrement d'une tâche
                  ...(rows.length > 0 && { checklist: { create: { items: { create: rows } } } }),
                  ...(documents.length > 0 && { documents: { create: documents } }),
                },
              })
            }

            // Notes avec leur id, désigné par les mentions des textes importés
            await tx.note.createMany({ data: importedNotes(data.notes) })

            // Filtres enregistrés, après les tags qu'ils désignent
            for (const { tagIds, ...filter } of savedFilterPlan.filters) {
              await tx.savedFilter.create({ data: { ...filter, tags: { connect: tagIds.map((id) => ({ id })) } } })
            }

            // Prochaine date et état cohérents avec les occurrences importées
            await normalizeImportedSeries(tx, new Date())
          },
          // Un gros fichier dépasse le délai par défaut (5 s) d'une transaction interactive
          { timeout: 120_000 },
        )
      } catch (error) {
        Logger.error("Erreur lors de l'import des données, base inchangée :", error)
        reply.code(500)
        return { statusCode: 500, error: 'Internal Server Error', message: "L'import a échoué, aucune donnée modifiée" }
      }

      await releaseDocumentFiles(previousDocuments.map((document) => document.sha256))

      for (const warning of warnings) {
        const problem = translate('fr', `importProblems.${warning.code}`, warning.params)
        Logger.warn(`Import corrigé : ${problem}`)
      }

      const counts: DataCounts = {
        boards: boardCount,
        stages: data.stages.length,
        tags: data.tags.length,
        tasks: data.tasks.length,
        checklistTemplates: templatePlan.templates.length,
        documents: taskDocuments.reduce((total, { rows }) => total + rows.length, 0),
        notes: data.notes?.length ?? 0,
      }
      Logger.info(
        `Import : ${counts.boards} tableau(x), ${counts.stages} colonne(s), ${counts.tags} tag(s), ${counts.tasks} tâche(s), ${counts.checklistTemplates} modèle(s) de checklist, ${counts.documents} document(s), ${counts.notes} note(s), ${savedFilterPlan.filters.length} filtre(s) enregistré(s)`,
      )
      return { ...counts, warnings }
    },
  )
}
