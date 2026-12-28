import { describe, expect, test } from 'vitest'
import { mergeNoteDraft } from '../../src/renderer/utils/noteDraft.helper'

/** Brouillon d'une note ouverte face à une modification faite par un assistant. */

const base = { title: 'Journal', content: 'Lundi.' }

describe('mergeNoteDraft', () => {
  test('reprend les champs du serveur sans saisie en attente', () => {
    const server = { title: 'Carnet', content: 'Lundi.\n\nMardi.' }
    expect(mergeNoteDraft({ ...base }, base, server)).toEqual(server)
  })

  test('garde le champ en cours de saisie et reprend l’autre', () => {
    const draft = { title: 'Journal', content: 'Lundi. Je tape' }
    const server = { title: 'Carnet', content: 'Lundi.\n\nMardi.' }
    expect(mergeNoteDraft(draft, base, server)).toEqual({ title: 'Carnet', content: 'Lundi. Je tape' })
  })

  test('laisse le titre affiché tel quel si le serveur n’en a pas changé (espace en cours de frappe)', () => {
    const draft = { title: 'Journal ', content: 'Lundi.' }
    expect(mergeNoteDraft(draft, base, base)).toEqual(draft)
  })
})
