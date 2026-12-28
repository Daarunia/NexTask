import { Prisma, type Task as PrismaTask } from '../../prisma/generated/prisma/client.js'
import { resolveTagIds } from './tag.helper.js'
import {
  sameChecklistTexts,
  setTaskChecklistItemChecked,
  syncTaskChecklist,
  taskChecklistTexts,
} from './checklist.helper.js'
import {
  cancelsSnooze,
  datesAfterUpdate,
  DUE_BEFORE_START,
  DueDateError,
  rearmsReminder,
  TaskFailure,
  taskInclude,
  withArchiveDate,
} from './task.helper.js'
import { withStageBoard } from './board.helper.js'
import {
  onArchiveStatesChanged,
  onOccurrenceDeleted,
  onTaskUpdated,
  recurrenceInputProblem,
} from './recurrence.helper.js'
import type { RecurrenceInput } from '../../shared/recurrence.constants.js'
import type { ChecklistItemInput } from '../../shared/checklist.constants.js'
import Logger from '../../logger.js'

type TransactionClient = Prisma.TransactionClient

/** Tâche renvoyée par les routes, avec ses relations (cf. taskInclude). */
export type TaskWithRelations = Prisma.TaskGetPayload<{ include: typeof taskInclude }>

/** Corps de PATCH /tasks/:id, une fois validé par Fastify. */
export type TaskUpdateBody = Omit<Prisma.TaskUncheckedUpdateInput, 'tags' | 'checklist'> & {
  tags?: string[]
  recurrence?: RecurrenceInput | null
  shiftDueDate?: boolean
  applyToSeries?: boolean
  checklistItems?: ChecklistItemInput[]
}

/** Tâche d'un lot de PATCH /tasks/batch (id requis). */
export type TaskBatchItem = Partial<PrismaTask> & { id: number }

/**
 * Met à jour une tâche dans la transaction de PATCH /tasks/:id : champs, tags,
 * checklist et série (cf. la route). Les refus (tâche ou colonne introuvable,
 * échéance avant le début, règle incohérente) arrivent avant toute écriture.
 *
 * @param tx Client Prisma de la transaction en cours
 * @param id Id de la tâche
 * @param body Corps de la requête
 * @param now Horodatage de référence
 * @returns Tâche mise à jour avec ses relations, ou le refus
 */
export async function updateTask(
  tx: TransactionClient,
  id: number,
  body: TaskUpdateBody,
  now: Date,
): Promise<TaskWithRelations | TaskFailure> {
  const { tags, recurrence, shiftDueDate = false, applyToSeries = true, checklistItems, ...data } = body

  // Si la startDate est repoussée dans le futur, on réarme la notification.
  if (rearmsReminder(data, now)) data.notifiedAt = null

  const current = await tx.task.findUnique({ where: { id }, include: { recurrence: true, tags: true } })
  if (!current) {
    Logger.warn(`Mise à jour de la tâche ${id} impossible, tâche introuvable`)
    return new TaskFailure(404, 'Tâche non trouvée')
  }

  // Date changée ou tâche archivée → le rappel reporté est annulé
  if (cancelsSnooze(data, current.startDate)) data.remindAt = null

  // Dates une fois la modification appliquée, échéance décalée comprise
  const { startDate, dueDate, valid } = datesAfterUpdate(data, current, shiftDueDate)
  if (!valid) return new TaskFailure(400, DUE_BEFORE_START)
  if (dueDate !== current.dueDate) data.dueDate = dueDate

  if (recurrence) {
    const problem = recurrenceInputProblem(recurrence, startDate)
    if (problem) return new TaskFailure(400, problem)
  }

  // Avant toute écriture, car la réponse d'erreur valide la transaction
  const fields = await withStageBoard(tx, data)
  if (!fields) {
    Logger.warn(`Mise à jour de la tâche ${id} impossible, colonne ${JSON.stringify(data.stageId)} introuvable`)
    return new TaskFailure(404, 'Colonne non trouvée')
  }

  const tagIds = tags === undefined ? undefined : await resolveTagIds(tx, tags)

  const task = await tx.task.update({
    where: { id },
    data: {
      ...withArchiveDate(fields, current.isHistorized, now),
      ...(tagIds && { tags: { set: tagIds.map((tagId) => ({ id: tagId })) } }),
    },
  })

  // Textes des points d'une occurrence avant l'enregistrement de sa checklist, car seul
  // un changement de textes part dans le modèle de la série, jamais une coche
  const previousTexts =
    checklistItems !== undefined && current.recurrence ? await taskChecklistTexts(tx, id) : undefined

  // Checklist remplacée avant la série, qui pourra en reprendre les textes
  await syncTaskChecklist(tx, id, checklistItems, now)

  // Série arrêtée, modifiée ou créée, modèle et attente d'archivage à jour
  const sent = {
    title: data.title !== undefined,
    description: data.description !== undefined,
    version: data.version !== undefined,
    priority: data.priority !== undefined,
    dueDate: dueDate !== current.dueDate,
    checklistItems: previousTexts !== undefined && !sameChecklistTexts(previousTexts, await taskChecklistTexts(tx, id)),
  }
  await onTaskUpdated(tx, { current, task, recurrence, startDate, applyToSeries, sent, tagIds }, now)

  return tx.task.findUniqueOrThrow({ where: { id }, include: taskInclude })
}

/**
 * Coche ou décoche un point de la checklist d'une tâche, qui compte alors comme
 * modifiée. La série n'est pas touchée (seuls les textes y vont).
 *
 * @param tx Client Prisma de la transaction en cours
 * @param id Id de la tâche
 * @param itemId Id du point
 * @param isChecked Nouvel état du point
 * @param now Horodatage de référence
 * @returns Tâche à jour avec ses relations, ou le refus si le point n'est pas dans sa checklist
 */
export async function checkTaskChecklistItem(
  tx: TransactionClient,
  id: number,
  itemId: number,
  isChecked: boolean,
  now: Date,
): Promise<TaskWithRelations | TaskFailure> {
  if (!(await setTaskChecklistItemChecked(tx, id, itemId, isChecked, now))) {
    Logger.warn(`Point ${itemId} introuvable dans la checklist de la tâche ${id}`)
    return new TaskFailure(404, 'Point de checklist non trouvé')
  }

  // La tâche compte comme modifiée, comme après un enregistrement du dialogue
  return tx.task.update({ where: { id }, data: { updatedAt: now }, include: taskInclude })
}

/**
 * Supprime une tâche. Supprimer l'occurrence au tableau d'une série « après
 * archivage » la libère comme un archivage (cf. onOccurrenceDeleted).
 *
 * @param tx Client Prisma de la transaction en cours
 * @param id Id de la tâche
 * @param now Horodatage de référence
 * @returns Empreintes de ses documents, dont les fichiers sont à libérer (cf. releaseDocumentFiles)
 * @throws Si la tâche n'existe pas
 */
export async function deleteTask(tx: TransactionClient, id: number, now: Date): Promise<string[]> {
  // Lues avant la suppression, la cascade emportant les lignes
  const documents = await tx.document.findMany({ where: { taskId: id }, select: { sha256: true } })
  const deleted = await tx.task.delete({ where: { id } })
  await onOccurrenceDeleted(tx, deleted, now)
  return documents.map((document) => document.sha256)
}

/**
 * Met à jour plusieurs tâches dans la transaction de PATCH /tasks/batch, puis
 * fait suivre leurs séries (archivage ou restauration, cf. onArchiveStatesChanged).
 * Le tableau d'une tâche suit la colonne envoyée, et reste le même pour une
 * tâche archivée (`stageId` null). Une colonne inconnue, ou une échéance qui
 * précéderait la date de début (cf. DueDateError), annule tout le lot.
 *
 * @param tx Client Prisma de la transaction en cours
 * @param tasks Tâches à mettre à jour (id requis)
 * @param now Horodatage de référence
 * @returns Tâches mises à jour, dans l'ordre reçu, avec le résumé de leur série à jour
 */
export async function updateTaskBatch(
  tx: TransactionClient,
  tasks: TaskBatchItem[],
  now: Date,
): Promise<TaskWithRelations[]> {
  const existing = await tx.task.findMany({
    where: { id: { in: tasks.map((t) => t.id) } },
    select: { id: true, isHistorized: true, startDate: true, dueDate: true },
  })
  const wasArchived = new Set(existing.filter((task) => task.isHistorized).map((task) => task.id))
  const previousDates = new Map(existing.map(({ id, startDate, dueDate }) => [id, { startDate, dueDate }]))

  const updated: TaskWithRelations[] = []
  for (const t of tasks) {
    // Le tableau suit la colonne, même celle d'un autre tableau (la série, elle,
    // ne suit pas, c'est le rôle d'un déplacement de tâche entre tableaux)
    const fields = await withStageBoard(tx, t)
    if (!fields) throw new Error(`Colonne ${t.stageId} introuvable pour la tâche ${t.id}`)
    const data = withArchiveDate(fields, wasArchived.has(t.id), now)

    // startDate repoussée dans le futur → on réarme la notification.
    if (rearmsReminder(data, now)) {
      data.notifiedAt = null
    }
    // Date changée ou tâche archivée → le rappel reporté est annulé
    const previous = previousDates.get(t.id) ?? { startDate: null, dueDate: null }
    if (cancelsSnooze(data, previous.startDate)) data.remindAt = null
    if (!datesAfterUpdate(data, previous).valid) throw new DueDateError()

    updated.push(await tx.task.update({ where: { id: t.id }, data, include: taskInclude }))
  }

  await onArchiveStatesChanged(
    tx,
    updated.map((task) => ({ wasArchived: wasArchived.has(task.id), task })),
    now,
  )

  // Relues dans l'ordre reçu : le résumé de leur série est à jour
  const fresh = await tx.task.findMany({
    where: { id: { in: updated.map((task) => task.id) } },
    include: taskInclude,
  })
  const freshById = new Map(fresh.map((task) => [task.id, task]))
  return updated.map((task) => freshById.get(task.id) ?? task)
}
