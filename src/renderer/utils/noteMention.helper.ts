import type MarkdownIt from 'markdown-it'
import type StateCore from 'markdown-it/lib/rules_core/state_core.mjs'
import type { Completion, CompletionContext, CompletionResult } from '@codemirror/autocomplete'
import type { EditorView } from '@codemirror/view'
import { matchNotes, noteIdFromHref, noteMention, type NoteSuggestionSource } from '@core/shared/note.helper'

/**
 * Mentions de notes dans les éditeurs Markdown (md-editor-v3) : rendu des
 * liens `[Titre](note:<id>)` en pastilles, et suggestions de notes à la
 * saisie de `[[`. Fonctions pures, branchées sur le store des notes par
 * markdownEditor.helper et KanbanMarkdownEditor.
 */

/** Classe des pastilles de mention, aussi lue au clic dans l'aperçu. */
export const NOTE_MENTION_CLASS = 'note-mention'

/** Classe ajoutée à la pastille d'une note supprimée. */
export const NOTE_MENTION_MISSING_CLASS = 'note-mention-missing'

/** Attribut qui porte l'id de la note sur une pastille. */
export const NOTE_MENTION_ID_ATTR = 'data-note-id'

/**
 * Ce que le rendu sait d'une note mentionnée : `null` tant que les notes ne
 * sont pas chargées (la mention garde alors le texte de son lien).
 */
export type NoteMentionInfo = { missing: false; title: string; tooltip: string } | { missing: true; tooltip: string }

/** Recherche d'une note mentionnée, par id. */
export type NoteMentionLookup = (id: number) => NoteMentionInfo | null

/**
 * Plugin markdown-it : chaque lien vers `note:<id>` devient une pastille
 * (classe, id de la note, infobulle native) dont le texte est le titre à jour
 * de la note. Une note supprimée garde le texte du lien, barré par la classe
 * NOTE_MENTION_MISSING_CLASS. Le lien ne mène nulle part (`#`) : le clic est
 * intercepté par l'aperçu, qui ouvre la note.
 * @param md Instance markdown-it
 * @param lookup Recherche de la note mentionnée
 */
export function noteMentionPlugin(md: MarkdownIt, lookup: NoteMentionLookup) {
  md.core.ruler.push('note_mentions', (state) => {
    for (const block of state.tokens) {
      const children = block.type === 'inline' ? block.children : null
      if (!children) continue
      for (let index = 0; index < children.length; index++) {
        if (children[index].type === 'link_open') renderMention(children, index, lookup, state.Token)
      }
    }
  })
}

/** Jetons markdown-it d'une ligne, et leur constructeur. */
type InlineTokens = NonNullable<StateCore['tokens'][number]['children']>
type TokenConstructor = StateCore['Token']

/**
 * Transforme en pastille le lien qui s'ouvre à `index`, s'il mène à une note.
 * @param children Jetons de la ligne
 * @param index Position du jeton d'ouverture du lien
 * @param lookup Recherche de la note mentionnée
 * @param Token Constructeur des jetons, pour le texte du titre
 */
function renderMention(children: InlineTokens, index: number, lookup: NoteMentionLookup, Token: TokenConstructor) {
  const open = children[index]
  const id = noteIdFromHref(open.attrGet('href'))
  const close = children.findIndex((token, at) => at > index && token.type === 'link_close')
  if (id === null || close === -1) return

  const info = lookup(id)
  open.attrSet('href', '#')
  open.attrSet('class', info?.missing ? `${NOTE_MENTION_CLASS} ${NOTE_MENTION_MISSING_CLASS}` : NOTE_MENTION_CLASS)
  open.attrSet(NOTE_MENTION_ID_ATTR, String(id))
  if (!info) return
  open.attrSet('title', info.tooltip)

  // Texte du lien remplacé par le titre à jour, mise en forme du lien comprise
  if (info.missing) return
  const text = new Token('text', '', 0)
  text.content = info.title
  children.splice(index + 1, close - index - 1, text)
}

/** Options des suggestions de notes d'un éditeur. */
export interface NoteCompletionOptions {
  /** Notes proposées, dans leur ordre de préférence */
  notes: () => readonly NoteSuggestionSource[]
  /** Libellé de la suggestion qui crée une note, d'après le titre saisi */
  createLabel: (title: string) => string
  /** Crée une note avant l'insertion de sa mention, `null` si la création a échoué (déjà signalée) */
  create: (title: string) => Promise<NoteSuggestionSource | null>
  /** Titre de la section des suggestions */
  section: string
}

// Saisie en cours après `[[`, sur la ligne, sans crochet
const MENTION_QUERY = /\[\[[^[\]\n]*$/

/**
 * Remplace la saisie `[[…` par la mention de la note, curseur placé après.
 * @param view Éditeur
 * @param from Début de la saisie (premier `[`)
 * @param to Fin de la saisie
 * @param note Note mentionnée
 */
function insertMention(view: EditorView, from: number, to: number, note: NoteSuggestionSource) {
  const insert = noteMention(note.id, note.title)
  view.dispatch({ changes: { from, to, insert }, selection: { anchor: from + insert.length } })
  view.focus()
}

/**
 * Source de suggestions CodeMirror (prop `completions` de md-editor-v3) : la
 * saisie de `[[` propose les notes dont le titre contient le texte qui suit,
 * et la création d'une note de ce titre. Le choix remplace la saisie par la
 * mention `[Titre](note:<id>)`.
 * @param options Notes proposées et création d'une note
 */
export function noteCompletionSource(options: NoteCompletionOptions) {
  return (context: CompletionContext): CompletionResult | null => {
    const match = context.matchBefore(MENTION_QUERY)
    if (!match) return null

    const query = match.text.slice(2)
    const title = query.trim()
    const completions: Completion[] = matchNotes(options.notes(), query).map((note) => ({
      label: note.title,
      type: 'note',
      section: options.section,
      apply: (view, _completion, from, to) => insertMention(view, from, to, note),
    }))

    if (title) {
      completions.push({
        label: options.createLabel(title),
        type: 'note-create',
        section: options.section,
        apply: (view, _completion, from, to) => {
          void options.create(title).then((note) => {
            if (!note) return
            // La saisie a pu bouger pendant la création : la mention va là où elle était
            const end = Math.min(to, view.state.doc.length)
            insertMention(view, Math.min(from, end), end, note)
          })
        },
      })
    }

    // Déjà filtrées et classées ici, CodeMirror les montre telles quelles
    return { from: match.from, options: completions, filter: false }
  }
}
