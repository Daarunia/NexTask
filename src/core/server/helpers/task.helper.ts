import { Prisma, type Task as PrismaTask } from '../../prisma/generated/prisma/client.js'
import type { FastifyReply } from 'fastify'
import type { NewTaskPosition } from '../../shared/settings.constants.js'
import { isDueBeforeStart, movedDueDate } from '../../shared/dueDate.helper.js'

type TransactionClient = Prisma.TransactionClient

/** Champs du résumé d'une série renvoyé avec ses occurrences (sans le modèle des occurrences). */
export const recurrenceSummarySelect = {
  id: true,
  anchor: true,
  frequency: true,
  interval: true,
  weekdays: true,
  monthlyMode: true,
  time: true,
  startsAt: true,
  endType: true,
  endsOn: true,
  maxCount: true,
  generatedCount: true,
  skipIfPending: true,
  leadDays: true,
  status: true,
  nextRunAt: true,
  boardId: true,
} as const

/**
 * Relations renvoyées avec chaque tâche, par toutes les routes (tâches,
 * colonnes) : ses tags triés par nom, le résumé de sa série, sa checklist avec
 * ses points dans l'ordre (null pour une tâche sans point), et ses documents
 * dans l'ordre d'ajout, sans leur empreinte. Lire une tâche ne touche jamais au
 * dossier des documents.
 */
export const taskInclude = {
  tags: { orderBy: { name: 'asc' } },
  recurrence: { select: recurrenceSummarySelect },
  checklist: { include: { items: { orderBy: { position: 'asc' } } } },
  documents: { select: { id: true, name: true, size: true, createdAt: true }, orderBy: { id: 'asc' } },
} as const

/**
 * Vrai si une mise à jour annule le rappel reporté de la tâche : archivage, ou
 * date de début changée ou retirée. La même date renvoyée telle quelle (le
 * dialogue l'envoie toujours) garde le report, de même qu'un `remindAt`
 * explicite (annulation d'un changement de date).
 *
 * @param data Données de la mise à jour
 * @param startDate Date de début avant la mise à jour
 */
export function cancelsSnooze(
  data: { isHistorized?: unknown; startDate?: unknown; remindAt?: unknown },
  startDate: Date | null,
): boolean {
  if (data.isHistorized === true) return true
  if (data.startDate === undefined || data.remindAt !== undefined) return false
  const next = data.startDate ? new Date(data.startDate as string | Date).getTime() : null
  return next !== (startDate?.getTime() ?? null)
}

/** Motif du refus d'une échéance antérieure au jour de début. */
export const DUE_BEFORE_START = "L'échéance ne peut pas précéder la date de début"

/** Échéance refusée dans une transaction, qui l'annule et vaut un 400. */
export class DueDateError extends Error {
  constructor() {
    super(DUE_BEFORE_START)
  }
}

/**
 * Début et échéance d'une tâche une fois une mise à jour appliquée. Le contrôle
 * porte sur les deux dates, même si une seule est envoyée, et ne se fait pas quand
 * aucune ne l'est.
 *
 * @param data Données de la mise à jour
 * @param current Dates avant la mise à jour
 * @param shiftDueDate Échéance non envoyée décalée quand le nouveau début la
 *   dépasse (déplacement d'une carte), plutôt que refusée
 * @returns Les deux dates, et `valid` faux si l'échéance précède le début
 */
export function datesAfterUpdate(
  data: { startDate?: unknown; dueDate?: unknown },
  current: { startDate: Date | null; dueDate: string | null },
  shiftDueDate = false,
): { startDate: Date | null; dueDate: string | null; valid: boolean } {
  let { startDate, dueDate } = current
  if (data.startDate !== undefined) startDate = data.startDate ? new Date(data.startDate as string | Date) : null
  if (data.dueDate !== undefined) dueDate = data.dueDate as string | null
  else if (shiftDueDate && data.startDate && startDate && dueDate) {
    dueDate = movedDueDate(dueDate, current.startDate, startDate)
  }

  const changed = data.startDate !== undefined || data.dueDate !== undefined
  return { startDate, dueDate, valid: !changed || !isDueBeforeStart(startDate, dueDate) }
}

/**
 * Position juste après la dernière tâche active d'une colonne (0 si elle est vide).
 *
 * @param tx Client Prisma de la transaction en cours
 * @param stageId Id de la colonne
 * @returns Position d'une tâche ajoutée en bas de la colonne
 */
export async function bottomPosition(tx: TransactionClient, stageId: number): Promise<number> {
  const { _max } = await tx.task.aggregate({
    where: { stageId, isHistorized: false },
    _max: { position: true },
  })

  return (_max.position ?? -1) + 1
}

/**
 * Libère une position dans une colonne : les tâches actives placées à cette
 * position ou après descendent d'un cran. Le renderer applique le même décalage
 * à son cache (cf. `insertCachedTask`), sans relire la colonne.
 *
 * @param tx Client Prisma de la transaction en cours
 * @param stageId Id de la colonne
 * @param position Position à libérer
 */
export async function makeRoomAt(tx: TransactionClient, stageId: number, position: number): Promise<void> {
  await tx.task.updateMany({
    where: { stageId, isHistorized: false, position: { gte: position } },
    data: { position: { increment: 1 } },
  })
}

/**
 * Position d'une nouvelle tâche dont le client ne fixe pas la place (ajout
 * rapide, accès MCP) : en haut de la colonne, les autres descendant d'un cran,
 * ou en bas, selon les paramètres.
 *
 * @param tx Client Prisma de la transaction en cours
 * @param stageId Id de la colonne
 * @param place Paramètre « position des nouvelles tâches »
 * @returns Position de la nouvelle tâche
 */
export async function defaultPosition(tx: TransactionClient, stageId: number, place: NewTaskPosition): Promise<number> {
  if (place === 'bottom') return bottomPosition(tx, stageId)
  await makeRoomAt(tx, stageId, 0)
  return 0
}

/**
 * Refus d'une opération sur une tâche, renvoyé (pas levé) par les helpers des
 * routes de tâches : la transaction se termine normalement, sans écriture faite
 * avant le refus, et la route répond avec ce code et ce message.
 */
export class TaskFailure {
  constructor(
    readonly status: 400 | 404 | 409,
    readonly error: string,
  ) {}
}

/**
 * Réponse d'une route de tâches : le résultat tel quel, ou le code et le
 * message d'un refus (cf. TaskFailure).
 *
 * @param reply Réponse Fastify
 * @param result Résultat du helper
 */
export function replyWith<T>(reply: FastifyReply, result: T | TaskFailure): T | { error: string } {
  if (!(result instanceof TaskFailure)) return result
  reply.code(result.status)
  return { error: result.error }
}

/**
 * Tri de GET /tasks : par colonne puis par position, sauf pour les tâches
 * archivées seules, de la plus récemment archivée à la plus ancienne.
 *
 * @param isHistorized Filtre sur l'archivage, absent pour toutes les tâches
 */
export function taskListOrder(isHistorized: boolean | undefined): Prisma.TaskOrderByWithRelationInput[] {
  return isHistorized
    ? [{ historizationDate: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }]
    : [{ stageId: 'asc' }, { position: 'asc' }]
}

/**
 * Données d'une mise à jour qui archive la tâche (`isHistorized: true`) alors
 * qu'elle ne l'était pas : sans date d'archivage fournie, c'est maintenant,
 * comme pour PUT /tasks/:id (la purge des archives et les séries « après
 * archivage » s'en servent).
 *
 * @param data Données de la mise à jour
 * @param wasArchived Tâche déjà archivée avant la mise à jour
 * @param now Maintenant
 */
export function withArchiveDate<T extends { isHistorized?: unknown; historizationDate?: unknown }>(
  data: T,
  wasArchived: boolean,
  now: Date,
): T {
  if (data.isHistorized !== true || wasArchived || data.historizationDate) return data
  return { ...data, historizationDate: now }
}

/**
 * Vrai si une mise à jour repousse la date de début dans le futur : la
 * notification est alors à réarmer (`notifiedAt` remis à null).
 *
 * @param data Données de la mise à jour
 * @param now Maintenant
 */
export function rearmsReminder(data: { startDate?: unknown }, now: Date): boolean {
  return !!data.startDate && new Date(data.startDate as string | Date) > now
}

/**
 * Données de la copie d'une tâche, placée juste sous l'originale dans sa
 * colonne : version, description, priorité, dates (et rappel déjà envoyé, mais
 * pas son report), tags et tableau. Hors de toute série.
 *
 * @param source Tâche copiée, au tableau
 * @param title Titre de la copie
 * @returns Données de la copie, sans sa checklist ni ses documents
 */
export function duplicateData(
  source: Pick<
    PrismaTask,
    'version' | 'description' | 'priority' | 'boardId' | 'position' | 'startDate' | 'dueDate' | 'notifiedAt'
  > & {
    stageId: number
    tags: readonly { id: number }[]
  },
  title: string,
): Prisma.TaskUncheckedCreateInput {
  return {
    title: title.trim(),
    version: source.version,
    description: source.description,
    priority: source.priority,
    stageId: source.stageId,
    boardId: source.boardId,
    position: source.position + 1,
    startDate: source.startDate,
    dueDate: source.dueDate,
    notifiedAt: source.notifiedAt,
    tags: { connect: source.tags.map((tag) => ({ id: tag.id })) },
  }
}
