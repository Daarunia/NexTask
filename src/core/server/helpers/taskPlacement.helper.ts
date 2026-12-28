import { Prisma } from '../../prisma/generated/prisma/client.js'
import { bottomPosition, makeRoomAt, TaskFailure, taskInclude } from './task.helper.js'
import { firstStageAmong, seriesPlacement, stagePlacement, type StagePlacement } from './board.helper.js'
import { onArchiveStatesChanged, onOccurrenceRestored } from './recurrence.helper.js'
import type { TaskWithRelations } from './taskUpdate.helper.js'
import type { SeriesPlacement } from '../../shared/recurrence.constants.js'
import Logger from '../../logger.js'

type TransactionClient = Prisma.TransactionClient

/** Place demandée à la restauration d'une tâche (annulation d'un archivage), et tableau de repli. */
export interface RestorePlace {
  stageId?: number
  position?: number
  boardId?: number
}

/** Tâche restaurée, avec l'occurrence retirée avec l'annulation de son archivage (cf. onOccurrenceRestored). */
export type RestoredTask = TaskWithRelations & { removedOccurrenceId: number | null }

/** Corps de POST /tasks/:id/move, une fois validé par Fastify. */
export interface MoveBody {
  stageId: number
  position?: number
  seriesPlace?: SeriesPlacement
}

/** Tâche déplacée, avec la place de sa série avant le déplacement s'il l'a changée. */
export type MovedTask = TaskWithRelations & { previousSeries: SeriesPlacement | null }

/**
 * Archive une tâche (PUT /tasks/:id) : elle quitte sa colonne et son rappel
 * reporté est annulé. Archiver la dernière occurrence au tableau d'une série
 * « après archivage » lui donne sa prochaine date (cf. onArchiveStatesChanged).
 *
 * @param tx Client Prisma de la transaction en cours
 * @param id Id de la tâche
 * @param now Horodatage de référence
 * @returns Tâche archivée
 * @throws Si la tâche n'existe pas
 */
export async function archiveTask(tx: TransactionClient, id: number, now: Date) {
  const current = await tx.task.findUniqueOrThrow({ where: { id }, select: { isHistorized: true } })

  // Mise à jour de la tâche pour la marquer comme historisée
  const task = await tx.task.update({
    where: { id },
    data: { isHistorized: true, historizationDate: now, stageId: null, remindAt: null },
  })
  await onArchiveStatesChanged(tx, [{ wasArchived: current.isHistorized, task }], now)
  return task
}

/**
 * Place d'une tâche restaurée : celle demandée si sa colonne existe encore (les
 * tâches qui l'occupent descendent d'un cran), sinon le bas de la première
 * colonne de son tableau, du tableau de repli, puis du premier tableau.
 *
 * @param tx Client Prisma de la transaction en cours
 * @param boardId Tableau de la tâche
 * @param place Place demandée et tableau de repli
 * @returns Colonne, tableau et position retenus, `null` si aucun de ces tableaux n'a de colonne
 */
async function restorePlacement(
  tx: TransactionClient,
  boardId: number | null,
  place: RestorePlace,
): Promise<{ placement: StagePlacement; position: number } | null> {
  // Place demandée, si sa colonne existe encore
  const requested = place.stageId === undefined ? null : await stagePlacement(tx, place.stageId)

  if (requested && place.position !== undefined) {
    await makeRoomAt(tx, requested.stageId, place.position)
    return { placement: requested, position: place.position }
  }

  // Tableau de la tâche, sinon celui de l'interface, sinon le premier : le premier qui a une colonne
  const firstStage = await firstStageAmong(tx, [boardId, place.boardId])
  if (!firstStage) return null

  // En bas de la colonne : après la plus grande position de ses tâches actives
  return { placement: firstStage, position: await bottomPosition(tx, firstStage.stageId) }
}

/**
 * Restaure une tâche archivée (POST /tasks/:id/restore), à sa place ou à la
 * place par défaut (cf. restorePlacement). Son tableau devient celui de la
 * colonne retenue. Une occurrence d'une série « après archivage » est de
 * nouveau attendue par sa série (cf. onOccurrenceRestored).
 *
 * @param tx Client Prisma de la transaction en cours
 * @param id Id de la tâche
 * @param place Place demandée et tableau de repli
 * @returns Tâche restaurée, ou le refus (introuvable, pas archivée, aucune colonne)
 */
export async function restoreTask(
  tx: TransactionClient,
  id: number,
  place: RestorePlace,
): Promise<RestoredTask | TaskFailure> {
  const task = await tx.task.findUnique({ where: { id } })
  if (!task) return new TaskFailure(404, 'Tâche non trouvée')
  if (!task.isHistorized) return new TaskFailure(409, "La tâche n'est pas archivée")

  const target = await restorePlacement(tx, task.boardId, place)
  if (!target) {
    Logger.warn(
      `Restauration de la tâche ${id} impossible, ni son tableau ${task.boardId}, ni le tableau ` +
        `de repli ${place.boardId}, ni le premier tableau n'a de colonne`,
    )
    return new TaskFailure(409, 'Aucune colonne pour restaurer la tâche')
  }
  const { placement, position } = target

  await tx.task.update({
    where: { id },
    data: { isHistorized: false, historizationDate: null, ...placement, position },
  })
  const removed = await onOccurrenceRestored(tx, task)

  // Relue après la série : son résumé est à jour
  const restored = await tx.task.findUniqueOrThrow({ where: { id }, include: taskInclude })
  Logger.info(`Tâche ${id} restaurée dans la colonne ${placement.stageId}, position ${position}`)
  return { ...restored, removedOccurrenceId: removed?.id ?? null }
}

/**
 * Déplace une tâche du tableau (POST /tasks/:id/move) vers une colonne, de son
 * tableau ou d'un autre. Si le tableau change, sa série en cours le suit, ou
 * reprend `seriesPlace` (annulation, cf. seriesPlacement).
 *
 * @param tx Client Prisma de la transaction en cours
 * @param id Id de la tâche
 * @param body Colonne, position (en bas si absente) et place à rendre à la série
 * @returns Tâche déplacée, ou le refus (tâche ou colonne introuvable, tâche archivée)
 */
export async function moveTask(tx: TransactionClient, id: number, body: MoveBody): Promise<MovedTask | TaskFailure> {
  const { stageId, position, seriesPlace } = body

  const task = await tx.task.findUnique({ where: { id }, include: { recurrence: true } })
  if (!task) return new TaskFailure(404, 'Tâche non trouvée')
  if (task.isHistorized || task.stageId === null) return new TaskFailure(409, 'Une tâche archivée ne se déplace pas')

  const placement = await stagePlacement(tx, stageId)
  if (!placement) {
    Logger.warn(`Déplacement de la tâche ${id} impossible, colonne ${stageId} introuvable`)
    return new TaskFailure(404, 'Colonne non trouvée')
  }

  let target: number
  if (position === undefined) {
    target = await bottomPosition(tx, placement.stageId)
  } else {
    target = position
    await makeRoomAt(tx, placement.stageId, target)
  }
  await tx.task.update({ where: { id }, data: { ...placement, position: target } })

  // Place de la série avant le déplacement, si celui-ci la change
  let previousSeries: SeriesPlacement | null = null
  if (placement.boardId !== task.boardId) {
    // Série en cours : ses prochaines occurrences suivent la tâche dans son nouveau tableau,
    // ou reprennent leur place d'avant l'envoi s'il est annulé
    const series = task.recurrence?.status === 'ended' ? null : task.recurrence
    if (series) {
      previousSeries = { stageId: series.stageId, boardId: series.boardId }
      const data = seriesPlace ? await seriesPlacement(tx, seriesPlace) : placement
      await tx.recurrence.update({ where: { id: series.id }, data })
    }

    const withSeries = series ? `, série ${series.id} comprise` : ''
    Logger.info(
      `Tâche ${id} déplacée du tableau ${task.boardId} vers le tableau ${placement.boardId}, ` +
        `colonne ${placement.stageId}, position ${target}${withSeries}`,
    )
  }

  const moved = await tx.task.findUniqueOrThrow({ where: { id }, include: taskInclude })
  return { ...moved, previousSeries }
}
