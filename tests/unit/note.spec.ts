import { describe, expect, test, vi } from 'vitest'
import MarkdownIt from 'markdown-it'
import { CompletionContext, type Completion } from '@codemirror/autocomplete'
import { EditorState } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import {
  matchNotes,
  mentionedNoteIds,
  mentionsNote,
  noteHref,
  noteIdFromHref,
  noteMention,
  noteMentionHrefMarker,
} from '@core/shared/note.helper'
import { importedNotes } from '@core/server/helpers/dataImport.helper'
import { NOTE_CONTENT_MAX_LENGTH, NOTE_TITLE_MAX_LENGTH } from '@core/shared/note.constants'
import { descriptionExcerpt } from '@core/shared/description.helper'
import {
  noteCompletionSource,
  noteMentionPlugin,
  type NoteMentionLookup,
} from '../../src/renderer/utils/noteMention.helper'

/**
 * Tests unitaires des mentions de notes : syntaxe `[Titre](note:<id>)`,
 * suggestions de `[[`, rendu en pastilles et import des notes (Vitest, cf.
 * vitest.config.ts), sans lancer l'app.
 */

describe('noteMention et noteIdFromHref', () => {
  test('la mention est un lien Markdown vers note:<id>', () => {
    expect(noteMention(42, 'Recette release')).toBe('[Recette release](note:42)')
    expect(noteHref(7)).toBe('note:7')
    expect(noteMentionHrefMarker(7)).toBe('](note:7)')
  })

  test('les crochets du titre ne ferment pas le texte du lien', () => {
    expect(noteMention(3, ' [WIP] Idées ')).toBe('[(WIP) Idées](note:3)')
  })

  test.each([
    ['note:42', 42],
    ['note:0', 0],
    ['note:', null],
    ['note:4a', null],
    ['https://example.com', null],
    ['', null],
    [null, null],
    [undefined, null],
  ])('noteIdFromHref(%j) = %j', (href, expected) => {
    expect(noteIdFromHref(href)).toBe(expected)
  })
})

describe('mentionedNoteIds et mentionsNote', () => {
  const text = 'Voir [Recette](note:42) puis [Conventions](note:7).\nEncore [Recette](note:42) et [site](https://x.io).'

  test('ids sans doublon, dans l’ordre de première apparition', () => {
    expect(mentionedNoteIds(text)).toEqual([42, 7])
    expect(mentionedNoteIds('Aucune mention, [lien](https://note:3.io)')).toEqual([])
  })

  test('mentionsNote ne confond pas un id avec son préfixe', () => {
    expect(mentionsNote(text, 42)).toBe(true)
    expect(mentionsNote(text, 4)).toBe(false)
    expect(mentionsNote(text, 7)).toBe(true)
  })

  test('l’extrait d’une description garde le titre de la mention', () => {
    expect(descriptionExcerpt('Suivre [Recette release](note:42) avant le tag')).toBe(
      'Suivre Recette release avant le tag',
    )
  })
})

describe('matchNotes', () => {
  const notes = [
    { id: 1, title: 'Recette release 1.13' },
    { id: 2, title: 'Release notes : modèle' },
    { id: 3, title: 'Idées planning' },
    { id: 4, title: 'Process de release mobile' },
  ]

  test('saisie vide : toutes les notes, dans l’ordre reçu, jusqu’à la limite', () => {
    expect(matchNotes(notes, '').map((n) => n.id)).toEqual([1, 2, 3, 4])
    expect(matchNotes(notes, '  ', 2).map((n) => n.id)).toEqual([1, 2])
  })

  test('titres qui commencent par la saisie d’abord, sans casse ni accents', () => {
    expect(matchNotes(notes, 'RELE').map((n) => n.id)).toEqual([2, 1, 4])
    expect(matchNotes(notes, 'idees').map((n) => n.id)).toEqual([3])
    expect(matchNotes(notes, 'inconnu')).toEqual([])
  })
})

describe('noteMentionPlugin', () => {
  /**
   * Rendu d'un texte avec le plugin, pour une recherche de notes donnée
   * @param text Texte Markdown
   * @param lookup Recherche de la note mentionnée
   */
  const render = (text: string, lookup: NoteMentionLookup) => {
    const md = new MarkdownIt()
    noteMentionPlugin(md, lookup)
    return md.renderInline(text)
  }

  test('pastille au titre à jour, avec l’id et l’extrait en infobulle', () => {
    const html = render('Voir [Ancien titre](note:42)', () => ({
      missing: false,
      title: 'Nouveau titre',
      tooltip: 'Nouveau titre\n\nExtrait',
    }))
    expect(html).toBe(
      'Voir <a href="#" class="note-mention" data-note-id="42" title="Nouveau titre\n\nExtrait">Nouveau titre</a>',
    )
  })

  test('note supprimée : texte du lien gardé, classe dédiée', () => {
    const html = render('[Vieille note](note:9)', () => ({ missing: true, tooltip: 'Note supprimée' }))
    expect(html).toBe(
      '<a href="#" class="note-mention note-mention-missing" data-note-id="9" title="Note supprimée">Vieille note</a>',
    )
  })

  test('notes pas encore chargées : pastille au texte du lien, sans infobulle', () => {
    expect(render('[**Gras**](note:5)', () => null)).toBe(
      '<a href="#" class="note-mention" data-note-id="5"><strong>Gras</strong></a>',
    )
  })

  test('les autres liens ne changent pas', () => {
    const lookup = vi.fn(() => null)
    expect(render('[site](https://example.com)', lookup)).toBe('<a href="https://example.com">site</a>')
    expect(lookup).not.toHaveBeenCalled()
  })
})

describe('noteCompletionSource', () => {
  const notes = [
    { id: 1, title: 'Recette release 1.13' },
    { id: 2, title: 'Idées planning' },
  ]

  /**
   * Suggestions proposées pour un texte, curseur à la fin
   * @param doc Texte de l'éditeur
   * @param create Création d'une note
   */
  const complete = (
    doc: string,
    create: (title: string) => Promise<{ id: number; title: string } | null> = async (title) => ({ id: 99, title }),
  ) => {
    const source = noteCompletionSource({
      notes: () => notes,
      createLabel: (title) => `Créer « ${title} »`,
      create,
      section: 'Notes',
    })
    return source(new CompletionContext(EditorState.create({ doc }), doc.length, false))
  }

  /**
   * Éditeur minimal qui applique les modifications à un texte
   * @param doc Texte de départ
   */
  const fakeView = (doc: string) => {
    const view = {
      state: EditorState.create({ doc }),
      dispatch: vi.fn((spec: Parameters<EditorView['dispatch']>[0]) => {
        view.state = view.state.update(spec as never).state
      }),
      focus: vi.fn(),
    }
    return view
  }

  test('rien sans [[ juste avant le curseur', () => {
    expect(complete('Texte simple')).toBeNull()
    expect(complete('[lien](https://x.io)')).toBeNull()
    expect(complete('[[fermé]] ')).toBeNull()
  })

  test('[[ propose les notes filtrées, puis la création', () => {
    const result = complete('Suivre [[rele')
    expect(result?.from).toBe('Suivre '.length)
    expect(result?.filter).toBe(false)
    expect(result?.options.map((option) => option.label)).toEqual(['Recette release 1.13', 'Créer « rele »'])
  })

  test('[[ seul : toutes les notes, sans création', () => {
    expect(complete('[[')?.options.map((option) => option.label)).toEqual(['Recette release 1.13', 'Idées planning'])
  })

  test('le choix d’une note remplace la saisie par sa mention', () => {
    const doc = 'Suivre [[rele'
    const result = complete(doc)!
    const view = fakeView(doc)
    const apply = result.options[0].apply as Exclude<Completion['apply'], string | undefined>
    apply(view as unknown as EditorView, result.options[0], result.from, doc.length)
    expect(view.state.doc.toString()).toBe('Suivre [Recette release 1.13](note:1)')
    expect(view.state.selection.main.head).toBe(view.state.doc.length)
  })

  test('la création insère la mention de la nouvelle note, rien si elle échoue', async () => {
    const doc = '[[Nouvelle idée'
    const create = vi.fn(async (title: string) => ({ id: 12, title }))
    const result = complete(doc, create)!
    const option = result.options.at(-1)!
    const view = fakeView(doc)
    const apply = option.apply as Exclude<Completion['apply'], string | undefined>
    apply(view as unknown as EditorView, option, result.from, doc.length)
    await vi.waitFor(() => expect(view.state.doc.toString()).toBe('[Nouvelle idée](note:12)'))
    expect(create).toHaveBeenCalledWith('Nouvelle idée')

    const failing = complete(
      doc,
      vi.fn(async () => null),
    )!
    const failedView = fakeView(doc)
    const failedOption = failing.options.at(-1)!
    ;(failedOption.apply as Exclude<Completion['apply'], string | undefined>)(
      failedView as unknown as EditorView,
      failedOption,
      failing.from,
      doc.length,
    )
    await Promise.resolve()
    expect(failedView.dispatch).not.toHaveBeenCalled()
  })
})

describe('importedNotes', () => {
  test('ids gardés, valeurs par défaut des exports partiels', () => {
    expect(importedNotes([{ id: 4, title: '  Idées  ' }])).toEqual([
      { id: 4, title: 'Idées', content: '', isPinned: false, createdAt: undefined, updatedAt: undefined },
    ])
    expect(importedNotes(undefined)).toEqual([])
  })

  test('titre sur une ligne, titre et contenu ramenés aux limites', () => {
    const [note] = importedNotes([
      {
        id: 1,
        title: `Ligne 1\nLigne 2${'x'.repeat(NOTE_TITLE_MAX_LENGTH)}`,
        content: 'y'.repeat(NOTE_CONTENT_MAX_LENGTH + 10),
        isPinned: true,
        createdAt: '2026-11-01T10:00:00.000Z',
        updatedAt: '2026-11-02T10:00:00.000Z',
      },
    ])
    expect(note.title.startsWith('Ligne 1 Ligne 2')).toBe(true)
    expect(note.title).toHaveLength(NOTE_TITLE_MAX_LENGTH)
    expect(note.content).toHaveLength(NOTE_CONTENT_MAX_LENGTH)
    expect(note).toMatchObject({ isPinned: true, updatedAt: '2026-11-02T10:00:00.000Z' })
  })
})
