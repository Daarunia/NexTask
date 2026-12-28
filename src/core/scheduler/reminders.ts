import { prisma } from '../server/prismaClient.js'
import Logger from '../logger.js'

/** Tâche échue dont le rappel vient d'être réclamé. */
export interface DueReminder {
  id: number
  title: string
  notifiedAt: Date // horodatage du rappel, qui désigne ses tâches à un report
}

/**
 * Réclame les rappels échus : marque comme notifiées les tâches dont la date de
 * début est passée, pas encore notifiées ni archivées, et celles dont le rappel
 * reporté est atteint (report vidé), et les rend. L'affichage
 * revient au client (notification OS de l'app desktop) : une tâche réclamée ne
 * l'est plus au passage suivant.
 *
 * Une seule requête (UPDATE … RETURNING) : deux clients qui réclament en même
 * temps ne reçoivent jamais la même tâche.
 *
 * @param now Horodatage de référence (injectable pour les tests)
 * @returns Tâches réclamées, vide s'il n'y en a aucune
 */
export async function claimDueReminders(now: Date = new Date()): Promise<DueReminder[]> {
  const claimed = await prisma.task.updateManyAndReturn({
    where: {
      isHistorized: false,
      // `lte` exclut déjà les valeurs nulles en Prisma
      OR: [{ startDate: { lte: now }, notifiedAt: null }, { remindAt: { lte: now } }],
    },
    data: { notifiedAt: now, remindAt: null },
    select: { id: true, title: true },
  })

  if (claimed.length > 0) Logger.info(`[scheduler] ${claimed.length} rappel(s) réclamé(s)`)
  return claimed.map((task) => ({ ...task, notifiedAt: now }))
}

/**
 * Reporte le rappel des tâches annoncées ensemble, désignées par l'horodatage
 * de ce rappel. Celles archivées, sans date ou annoncées de nouveau depuis sont
 * ignorées, comme une copie, créée après le rappel dont elle reprend la date.
 *
 * @param notifiedAt Horodatage du rappel (`notifiedAt` des tâches annoncées)
 * @param remindAt Date du prochain rappel
 * @returns Nombre de tâches reportées
 */
export async function snoozeReminders(notifiedAt: Date, remindAt: Date): Promise<number> {
  const { count } = await prisma.task.updateMany({
    where: { notifiedAt, createdAt: { lte: notifiedAt }, startDate: { not: null }, isHistorized: false },
    data: { remindAt },
  })
  Logger.info(`[scheduler] Rappel de ${count} tâche(s) reporté au ${remindAt.toISOString()}`)
  return count
}
