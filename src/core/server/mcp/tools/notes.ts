import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import { NOTE_TITLE_MAX_LENGTH } from '../../../shared/note.constants.js'
import { descriptionExcerpt } from '../../../shared/description.helper.js'
import { matchExcerpt, normalizeSearchText, searchTerms } from '../../../shared/search.helper.js'
import type { Api } from '../api.js'
import { runTool, type ToolContext } from '../context.js'
import { noteDetail, noteSummary } from '../format.js'
import { loadWorkspace, ToolError } from '../resolve.js'
import type { ApiNote, ApiNoteBacklinks } from '../types.js'
import { SEARCH_DEFAULT_LIMIT, SEARCH_MAX_LIMIT } from './read.js'

/**
 * Outils des notes de la page Notes : recherche, lecture, création et
 * modification. Aucun ne supprime : une note n'a pas d'archive, sa suppression
 * serait définitive et reste à l'utilisateur.
 */

/**
 * Taille maximale d'un contenu envoyé en un appel, pour rester sous la taille
 * d'une requête MCP (cf. MCP_BODY_LIMIT). Une note plus longue s'écrit en
 * plusieurs ajouts, jusqu'à la limite de l'API.
 */
export const NOTE_CALL_MAX_LENGTH = 200 * 1024

/** Paramètres de la recherche. */
const searchNotesSchema = z.object({
  query: z.string().optional().describe('Words to find'),
  pinned: z.boolean().optional().describe('true: only pinned notes; false: only the others'),
  limit: z.number().int().min(1).max(SEARCH_MAX_LIMIT).default(SEARCH_DEFAULT_LIMIT),
})

/**
 * Note par id. L'API n'a pas de route pour une seule note, elle est prise dans la liste.
 *
 * @param api API
 * @param id Id de la note
 * @throws {ToolError} Note inconnue
 */
async function loadNote(api: Api, id: number): Promise<ApiNote> {
  const note = (await api.get<ApiNote[]>('/notes')).find((item) => item.id === id)
  if (!note) throw new ToolError(`Unknown note ${id}. Call search_notes to find note ids.`)
  return note
}

/**
 * Recherche de notes. L'ordre de l'API est gardé (épinglées, puis les plus
 * récemment modifiées), les titres qui contiennent les mots passant en tête.
 *
 * @param api API
 * @param args Critères de la recherche
 */
async function searchNotes(api: Api, args: z.output<typeof searchNotesSchema>) {
  const terms = searchTerms(args.query ?? '')
  const matches = (text: string) => {
    const normalized = normalizeSearchText(text)
    return terms.every((term) => normalized.includes(term))
  }

  const found = (await api.get<ApiNote[]>('/notes')).filter(
    (note) =>
      (args.pinned === undefined || note.isPinned === args.pinned) &&
      (!terms.length || matches(`${note.title} ${descriptionExcerpt(note.content, Infinity)}`)),
  )
  if (terms.length) found.sort((a, b) => Number(matches(b.title)) - Number(matches(a.title)))

  return {
    total: found.length,
    notes: found
      .slice(0, args.limit)
      .map((note) => noteSummary(note, terms.length ? matchExcerpt(note.content, terms, 60) : undefined)),
  }
}

/**
 * Enregistre les outils des notes.
 *
 * @param server Serveur MCP
 * @param context Contexte des outils
 */
export function registerNoteTools(server: McpServer, { api }: ToolContext): void {
  server.registerTool(
    'search_notes',
    {
      title: 'Search notes',
      description:
        'Find or list notes of the Notes page by words (title and content; case and accents ignored, all words ' +
        'required) and pinned state. Without words, lists pinned notes first, then the most recently modified. ' +
        'Returns summaries; call get_note for the full content.',
      inputSchema: searchNotesSchema,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    (args) => runTool('search_notes', () => searchNotes(api, args)),
  )

  server.registerTool(
    'get_note',
    {
      title: 'Get note',
      description: 'Full Markdown content of a note, with the tasks (archived included) and notes that mention it.',
      inputSchema: z.object({ id: z.number().int().describe('Note id') }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    ({ id }) =>
      runTool('get_note', async () => {
        const note = await loadNote(api, id)
        const [workspace, backlinks] = await Promise.all([
          loadWorkspace(api),
          api.get<ApiNoteBacklinks>(`/notes/${id}/backlinks`),
        ])
        return noteDetail(note, backlinks, workspace)
      }),
  )

  server.registerTool(
    'create_note',
    {
      title: 'Create note',
      description:
        'Create a note in the Notes page, for lasting reference content that is not a to-do (meeting notes, ' +
        'procedures, research). To link it from a task, put `[Title](note:<id>)` in the task description.',
      inputSchema: z.object({
        title: z.string().min(1).max(NOTE_TITLE_MAX_LENGTH),
        content: z.string().max(NOTE_CALL_MAX_LENGTH).optional().describe('Markdown'),
        pinned: z.boolean().optional().describe('Pinned at the top of the notes (default: false)'),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    (args) =>
      runTool('create_note', async () =>
        noteSummary(
          await api.send<ApiNote>('POST', '/notes', {
            title: args.title.trim(),
            content: args.content ?? '',
            isPinned: args.pinned ?? false,
          }),
        ),
      ),
  )

  server.registerTool(
    'update_note',
    {
      title: 'Update note',
      description:
        'Change a note: title, content (replaced, or `appendToContent` to add a paragraph at the end without ' +
        'resending the note), pinned state. Read the note with get_note before replacing its content. Fields left ' +
        'out stay unchanged. Returns a summary.',
      inputSchema: z.object({
        id: z.number().int().describe('Note id'),
        title: z.string().min(1).max(NOTE_TITLE_MAX_LENGTH).optional(),
        content: z
          .string()
          .max(NOTE_CALL_MAX_LENGTH)
          .optional()
          .describe('New Markdown content, replaces the current one'),
        appendToContent: z
          .string()
          .min(1)
          .max(NOTE_CALL_MAX_LENGTH)
          .optional()
          .describe('Markdown added at the end of the content'),
        pinned: z.boolean().optional().describe('Pin (true) or unpin (false)'),
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    },
    (args) =>
      runTool('update_note', async () => {
        if (args.content !== undefined && args.appendToContent !== undefined) {
          throw new ToolError('Pass either content or appendToContent, not both.')
        }

        const body: Record<string, unknown> = {}
        if (args.title !== undefined) body.title = args.title.trim()
        if (args.content !== undefined) body.content = args.content
        if (args.appendToContent !== undefined) {
          const base = (await loadNote(api, args.id)).content.trimEnd()
          body.content = base ? `${base}\n\n${args.appendToContent}` : args.appendToContent
        }
        if (args.pinned !== undefined) body.isPinned = args.pinned

        if (!Object.keys(body).length) throw new ToolError('Nothing to change.')
        return noteSummary(await api.send<ApiNote>('PATCH', `/notes/${args.id}`, body))
      }),
  )
}
