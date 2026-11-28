/**
 * Entité 'Note' : texte Markdown libre de la page Notes, mentionnable depuis
 * une description de tâche ou une autre note par `[[` (lien `[Titre](note:<id>)`).
 */
export interface Note {
  id: number
  title: string
  content: string
  isPinned: boolean
  createdAt: string
  updatedAt: string
  mentionCount: number // tâches, archivées comprises, dont la description mentionne la note
}

/** Modification envoyée par `PATCH /notes/:id`, au moins un champ. */
export interface NoteChanges {
  title?: string
  content?: string
  isPinned?: boolean
}

/** Tâche qui mentionne une note (GET /notes/:id/backlinks). */
export interface NoteBacklinkTask {
  id: number
  title: string
  isHistorized: boolean
  boardId: number | null
  stageId: number | null
}

/** Tâches et notes qui mentionnent une note. */
export interface NoteBacklinks {
  tasks: NoteBacklinkTask[]
  notes: { id: number; title: string }[]
}
