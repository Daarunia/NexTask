import { prisma } from '../prismaClient.js'
import { mentionedNoteIds, mentionsNote, noteMentionHrefMarker } from '../../shared/note.helper.js'
import { NOTE_HREF_PREFIX } from '../../shared/note.constants.js'

/**
 * Lectures des mentions de notes côté serveur. Les mentions vivent dans les
 * textes Markdown (descriptions des tâches, contenus des notes), sans table de
 * liens à tenir à jour : elles sont relues à la demande.
 */

/**
 * Nombre de tâches, archivées comprises, qui mentionnent chaque note.
 * @returns Nombre de tâches par id de note (absente = aucune)
 */
export async function taskMentionCounts(): Promise<Map<number, number>> {
  // Préfiltre SQL sur l'adresse des mentions, le décompte exact se fait ensuite
  const tasks = await prisma.task.findMany({
    where: { description: { contains: `](${NOTE_HREF_PREFIX}` } },
    select: { description: true },
  })

  const counts = new Map<number, number>()
  for (const { description } of tasks) {
    for (const id of mentionedNoteIds(description)) counts.set(id, (counts.get(id) ?? 0) + 1)
  }
  return counts
}

/**
 * Tâches (archivées comprises) et autres notes qui mentionnent une note,
 * triées par titre.
 * @param noteId Id de la note
 */
export async function noteBacklinks(noteId: number) {
  const marker = noteMentionHrefMarker(noteId)
  const [tasks, notes] = await prisma.$transaction([
    prisma.task.findMany({
      where: { description: { contains: marker } },
      select: { id: true, title: true, isHistorized: true, boardId: true, stageId: true, description: true },
      orderBy: [{ isHistorized: 'asc' }, { title: 'asc' }],
    }),
    prisma.note.findMany({
      where: { content: { contains: marker }, id: { not: noteId } },
      select: { id: true, title: true, content: true },
      orderBy: { title: 'asc' },
    }),
  ])

  // Contrôle exact après le LIKE de SQLite, insensible à la casse
  return {
    tasks: tasks
      .filter((task) => mentionsNote(task.description, noteId))
      .map(({ id, title, isHistorized, boardId, stageId }) => ({ id, title, isHistorized, boardId, stageId })),
    notes: notes.filter((note) => mentionsNote(note.content, noteId)).map(({ id, title }) => ({ id, title })),
  }
}
