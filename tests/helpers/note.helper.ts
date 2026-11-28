import { APIRequestContext, expect } from '@playwright/test'
import { API } from './api.helper'

/**
 * Helpers des tests E2E des notes : appels directs à l'API (création,
 * lecture, mentions), sans passer par l'interface.
 */

/** Note renvoyée par l'API. */
export interface ApiNote {
  id: number
  title: string
  content: string
  isPinned: boolean
  createdAt: string
  updatedAt: string
  mentionCount: number
}

/**
 * Crée une note via POST /notes.
 * @param request Contexte de requête Playwright
 * @param title Titre
 * @param data Contenu et épinglage
 */
export async function createNoteViaApi(
  request: APIRequestContext,
  title: string,
  data: { content?: string; isPinned?: boolean } = {},
): Promise<ApiNote> {
  const res = await request.post(`${API}/notes`, { data: { title, ...data } })
  expect(res.status(), await res.text()).toBe(201)
  return res.json()
}

/**
 * Notes en base, dans leur ordre (épinglées, puis les plus récentes).
 * @param request Contexte de requête Playwright
 */
export async function listNotes(request: APIRequestContext): Promise<ApiNote[]> {
  const res = await request.get(`${API}/notes`)
  expect(res.ok()).toBe(true)
  return res.json()
}

/**
 * Note en base, repérée par son id.
 * @param request Contexte de requête Playwright
 * @param id Id de la note
 */
export async function getNote(request: APIRequestContext, id: number): Promise<ApiNote | undefined> {
  return (await listNotes(request)).find((note) => note.id === id)
}

/**
 * Remplace la description d'une tâche via PATCH /tasks/:id.
 * @param request Contexte de requête Playwright
 * @param taskId Id de la tâche
 * @param description Description Markdown
 */
export async function setTaskDescription(request: APIRequestContext, taskId: number, description: string) {
  const res = await request.patch(`${API}/tasks/${taskId}`, { data: { description } })
  expect(res.ok(), await res.text()).toBe(true)
}

/**
 * Mention Markdown d'une note, telle que l'insère l'éditeur.
 * @param note Note mentionnée
 */
export function mentionOf(note: Pick<ApiNote, 'id' | 'title'>): string {
  return `[${note.title}](note:${note.id})`
}
