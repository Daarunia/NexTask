import { Prisma } from '../../prisma/generated/prisma/client.js'
import { resolveTagIds } from './tag.helper.js'
import { syncTaskChecklist, templateChecklistInput } from './checklist.helper.js'
import {
  defaultPosition,
  DUE_BEFORE_START,
  duplicateData,
  makeRoomAt,
  TaskFailure,
  taskInclude,
} from './task.helper.js'
import { firstStageAmong, stagePlacement } from './board.helper.js'
import { createSeries, recurrenceInputProblem } from './recurrence.helper.js'
import type { TaskWithRelations } from './taskUpdate.helper.js'
import type { RecurrenceInput } from '../../shared/recurrence.constants.js'
import type { ChecklistItemInput } from '../../shared/checklist.constants.js'
import type { NewTaskPosition } from '../../shared/settings.constants.js'
import { isDueBeforeStart } from '../../shared/dueDate.helper.js'
import Logger from '../../logger.js'

type TransactionClient = Prisma.TransactionClient

/** Paramètres repris par une tâche créée sans version ni position. */
export interface TaskDefaults {
  defaultTaskVersion: string
  newTaskPosition: NewTaskPosition
}

/**
 * Corps de POST /tasks, une fois validé par Fastify. Version, description et
 * position sont facultatives (défauts des paramètres, cf. la route).
 */
export type TaskCreateBody = Omit<
  Prisma.TaskUncheckedCreateInput,
  'tags' | 'checklist' | 'version' | 'description' | 'position'
> & {
  version?: string
  description?: string
  position?: number
  tags?: string[]
  recurrence?: RecurrenceInput
  checklistItems?: ChecklistItemInput[]
}

/** Corps de POST /tasks/quick-add, une fois validé par Fastify. */
export interface QuickAddBody {
  title: string
  stageId?: number
  checklistTemplateId?: number
  startDate?: string | null
  tags?: string[]
  recurrence?: RecurrenceInput
}

/**
 * Motif du refus d'une création, contrôlé avant la transaction : échéance qui
 * précède la date de début, ou règle de répétition incohérente.
 *
 * @param startDate Date de début de la tâche
 * @param dueDate Échéance de la tâche
 * @param recurrence Règle de répétition, absente hors série
 * @returns Motif du refus, `null` si la création est possible
 */
export function taskCreationProblem(
  startDate: Date | null,
  dueDate: string | null,
  recurrence: RecurrenceInput | undefined,
): string | null {
  if (isDueBeforeStart(startDate, dueDate)) return DUE_BEFORE_START
  return recurrence ? recurrenceInputProblem(recurrence, startDate) : null
}

/**
 * Crée une tâche dans la transaction de POST /tasks : tags rapprochés ou créés,
 * checklist, puis série. Le tableau de la tâche est celui de sa colonne.
 *
 * @param tx Client Prisma de la transaction en cours
 * @param body Corps de la requête, déjà contrôlé (cf. taskCreationProblem)
 * @param defaults Version et place tirées des paramètres
 * @param now Horodatage de référence
 * @returns Tâche créée avec ses relations, ou le refus si la colonne n'existe pas
 */
export async function createTask(
  tx: TransactionClient,
  body: TaskCreateBody,
  defaults: TaskDefaults,
  now: Date,
): Promise<TaskWithRelations | TaskFailure> {
  const { tags, recurrence, checklistItems, version, description, position, ...data } = body

  // Avant toute écriture, car la réponse d'erreur valide la transaction
  const placement = await stagePlacement(tx, data.stageId as number)
  if (!placement) {
    Logger.warn(`Création de tâche refusée, colonne ${data.stageId} introuvable`)
    return new TaskFailure(404, 'Colonne non trouvée')
  }

  const tagIds = tags ? await resolveTagIds(tx, tags) : []
  const place = position ?? (await defaultPosition(tx, placement.stageId, defaults.newTaskPosition))
  // Placement en dernier, il remplace un `boardId` envoyé par le client
  const task = await tx.task.create({
    data: {
      ...data,
      version: version ?? defaults.defaultTaskVersion,
      description: description ?? '',
      position: place,
      ...placement,
      tags: { connect: tagIds.map((tagId) => ({ id: tagId })) },
    },
  })

  // Checklist écrite avant la série, qui pourra en reprendre les textes
  await syncTaskChecklist(tx, task.id, checklistItems, now)
  if (recurrence) await createSeries(tx, task, recurrence, tagIds, now)

  return tx.task.findUniqueOrThrow({ where: { id: task.id }, include: taskInclude })
}

/**
 * Crée une tâche dans la transaction de POST /tasks/quick-add : colonne
 * demandée, sinon première colonne du dernier tableau affiché, sinon du
 * premier ; version et place des paramètres ; points d'un modèle de checklist.
 *
 * @param tx Client Prisma de la transaction en cours
 * @param body Corps de la requête, règle de répétition déjà contrôlée
 * @param defaults Version et place tirées des paramètres
 * @param lastBoardId Dernier tableau affiché (paramètre `lastBoardId`)
 * @param now Horodatage de référence
 * @returns Tâche créée avec ses relations, ou le refus s'il n'y a aucune colonne
 */
export async function quickAddTask(
  tx: TransactionClient,
  body: QuickAddBody,
  defaults: TaskDefaults,
  lastBoardId: number | null,
  now: Date,
): Promise<TaskWithRelations | TaskFailure> {
  const { title, stageId, checklistTemplateId, startDate = null, tags = [], recurrence } = body

  // Colonne demandée, sinon première colonne du dernier tableau affiché, sinon du premier
  const placement =
    (stageId === undefined ? null : await stagePlacement(tx, stageId)) ?? (await firstStageAmong(tx, [lastBoardId]))
  if (!placement) return new TaskFailure(409, 'Aucune colonne pour ajouter la tâche')

  const position = await defaultPosition(tx, placement.stageId, defaults.newTaskPosition)
  const items = checklistTemplateId === undefined ? [] : await templateChecklistInput(tx, checklistTemplateId)
  const tagIds = await resolveTagIds(tx, tags)

  const task = await tx.task.create({
    data: {
      title: title.trim(),
      version: defaults.defaultTaskVersion,
      description: '',
      startDate,
      ...placement,
      position,
      tags: { connect: tagIds.map((id) => ({ id })) },
    },
  })
  // Checklist écrite avant la série, qui en reprend les textes
  await syncTaskChecklist(tx, task.id, items, now)
  if (recurrence) await createSeries(tx, task, recurrence, tagIds, now)

  Logger.info(`Ajout rapide : tâche ${task.id} créée dans la colonne ${placement.stageId} (${items.length} point(s))`)
  return tx.task.findUniqueOrThrow({ where: { id: task.id }, include: taskInclude })
}

/**
 * Duplique une tâche du tableau dans la transaction de POST /tasks/:id/duplicate :
 * copie sous l'originale (les tâches suivantes descendent d'un cran), points de
 * la checklist décochés, documents sur les mêmes fichiers.
 *
 * @param tx Client Prisma de la transaction en cours
 * @param id Id de la tâche à dupliquer
 * @param title Titre de la copie
 * @param now Horodatage de référence
 * @returns Copie avec ses relations, ou le refus si la tâche n'existe pas ou est archivée
 */
export async function duplicateTask(
  tx: TransactionClient,
  id: number,
  title: string,
  now: Date,
): Promise<TaskWithRelations | TaskFailure> {
  const source = await tx.task.findUnique({ where: { id }, include: taskInclude })
  if (!source) return new TaskFailure(404, 'Tâche non trouvée')
  if (source.isHistorized || source.stageId === null) {
    return new TaskFailure(409, 'Une tâche archivée ne se duplique pas')
  }

  const position = source.position + 1
  await makeRoomAt(tx, source.stageId, position)

  const copy = await tx.task.create({ data: duplicateData({ ...source, stageId: source.stageId }, title) })
  const items = (source.checklist?.items ?? []).map((item) => ({ text: item.text, isChecked: false }))
  await syncTaskChecklist(tx, copy.id, items, now)

  const documents = await tx.document.findMany({
    where: { taskId: id },
    select: { name: true, size: true, sha256: true },
    orderBy: { id: 'asc' },
  })
  await tx.document.createMany({ data: documents.map((document) => ({ ...document, taskId: copy.id })) })

  Logger.info(`Tâche ${id} dupliquée en ${copy.id} (colonne ${source.stageId}, position ${position})`)
  return tx.task.findUniqueOrThrow({ where: { id: copy.id }, include: taskInclude })
}
