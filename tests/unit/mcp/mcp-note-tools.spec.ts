import { describe, expect, test } from 'vitest'
import { connect, FakeApi, note, task } from './fake-api'

/**
 * Outils des notes du serveur MCP (search_notes, get_note, create_note,
 * update_note), appelés par un vrai client MCP sur une fausse API en mémoire.
 */

describe('search_notes', () => {
  const notes = [
    note({ id: 1, title: 'Recette release', content: 'Prévenir **les équipes** du planning', isPinned: true }),
    note({ id: 2, title: 'Idées', content: 'x '.repeat(300), mentionCount: 2 }),
    note({ id: 3, title: 'Planning', content: '' }),
  ]

  test("liste les notes dans l'ordre de l'API, avec un extrait à la place du contenu", async () => {
    const { json } = await connect(new FakeApi({ notes }))

    const result = await json('search_notes')

    expect(result.total).toBe(3)
    expect(result.notes.map((item: any) => item.id)).toEqual([1, 2, 3])
    expect(result.notes[0]).toEqual({
      id: 1,
      title: 'Recette release',
      pinned: true,
      updatedAt: '2026-11-18T10:00+01:00',
      excerpt: 'Prévenir les équipes du planning',
    })
    expect(result.notes[1]).toMatchObject({ mentionedByTasks: 2 })
    expect(result.notes[1].excerpt.length).toBeLessThanOrEqual(201)
    expect(result.notes[2]).not.toHaveProperty('excerpt')
  })

  test('cherche dans le titre et le contenu sans casse ni accents, titres en tête', async () => {
    const { json } = await connect(new FakeApi({ notes }))

    expect((await json('search_notes', { query: 'PLANNING' })).notes.map((item: any) => item.id)).toEqual([3, 1])

    const both = await json('search_notes', { query: 'release equipes' })
    expect(both.notes.map((item: any) => item.id)).toEqual([1])
    expect(both.notes[0].excerpt).toContain('équipes')
  })

  test("filtre selon l'épinglage et limite le nombre de notes, en gardant le total", async () => {
    const { json } = await connect(new FakeApi({ notes }))

    expect((await json('search_notes', { pinned: true })).notes.map((item: any) => item.id)).toEqual([1])
    const others = await json('search_notes', { pinned: false, limit: 1 })
    expect(others.total).toBe(2)
    expect(others.notes.map((item: any) => item.id)).toEqual([2])
  })
})

describe('get_note', () => {
  test('rend le contenu entier, les tâches et les notes qui la mentionnent', async () => {
    const content = `# Plan\n${'long '.repeat(200)}`
    const api = new FakeApi({
      notes: [note({ id: 4, title: 'Recette', content }), note({ id: 5, title: 'Sommaire', content: '[R](note:4)' })],
      tasks: [
        task({ id: 1, title: 'Release', description: 'Voir [Recette](note:4)' }),
        task({ id: 2, title: 'Ancienne', description: '[x](note:4)', isHistorized: true, stageId: null }),
        task({ id: 3, title: 'Autre note', description: '[x](note:42)' }),
      ],
    })
    const { json } = await connect(api)

    const result = await json('get_note', { id: 4 })

    expect(result).toEqual({
      id: 4,
      title: 'Recette',
      pinned: false,
      content,
      mentionedByTasks: [
        { id: 1, title: 'Release', board: 'Perso', column: 'À faire' },
        { id: 2, title: 'Ancienne', board: 'Perso', archived: true },
      ],
      mentionedByNotes: [{ id: 5, title: 'Sommaire' }],
      createdAt: '2026-11-01T10:00+01:00',
      updatedAt: '2026-11-18T10:00+01:00',
    })
  })

  test('refuse une note inconnue', async () => {
    const { call } = await connect(new FakeApi())
    const result = await call('get_note', { id: 404 })
    expect(result.isError).toBe(true)
    expect(result.content[0].text).toContain('Unknown note 404')
  })
})

describe('create_note', () => {
  test('crée la note, titre nettoyé, vide et non épinglée par défaut', async () => {
    const api = new FakeApi()
    const { json } = await connect(api)

    const result = await json('create_note', { title: ' Compte rendu ' })
    await json('create_note', { title: 'Idées', content: '- une', pinned: true })

    expect(api.writes).toEqual([
      { method: 'POST', url: '/notes', body: { title: 'Compte rendu', content: '', isPinned: false } },
      { method: 'POST', url: '/notes', body: { title: 'Idées', content: '- une', isPinned: true } },
    ])
    expect(result).toMatchObject({ id: expect.any(Number), title: 'Compte rendu' })
  })

  test('refuse un titre trop long', async () => {
    const api = new FakeApi()
    const { call } = await connect(api)
    expect((await call('create_note', { title: 'x'.repeat(201) })).isError).toBe(true)
    expect(api.writes).toEqual([])
  })
})

describe('update_note', () => {
  test("n'envoie que les champs donnés", async () => {
    const api = new FakeApi({ notes: [note({ id: 1, title: 'A', content: 'ancien' })] })
    const { json } = await connect(api)

    await json('update_note', { id: 1, title: ' B ', pinned: true })
    await json('update_note', { id: 1, content: '' })

    expect(api.writes.map((write) => write.body)).toEqual([{ title: 'B', isPinned: true }, { content: '' }])
  })

  test('ajoute un paragraphe à la fin, et rend un résumé sans le contenu', async () => {
    const api = new FakeApi({
      notes: [note({ id: 1, title: 'Journal', content: 'Lundi.\n' }), note({ id: 2, title: 'Vide' })],
    })
    const { json } = await connect(api)

    const result = await json('update_note', { id: 1, appendToContent: 'Mardi.' })
    await json('update_note', { id: 2, appendToContent: 'Premier.' })

    expect(api.writes).toEqual([
      { method: 'PATCH', url: '/notes/1', body: { content: 'Lundi.\n\nMardi.' } },
      { method: 'PATCH', url: '/notes/2', body: { content: 'Premier.' } },
    ])
    expect(result).not.toHaveProperty('content')
  })

  test('refuse contenu et ajout ensemble, un appel sans changement et une note inconnue', async () => {
    const api = new FakeApi({ notes: [note({ id: 1, title: 'A' })] })
    const { call } = await connect(api)

    expect((await call('update_note', { id: 1, content: 'x', appendToContent: 'y' })).isError).toBe(true)
    expect((await call('update_note', { id: 1 })).content[0].text).toBe('Nothing to change.')
    expect((await call('update_note', { id: 9, appendToContent: 'y' })).content[0].text).toContain('Unknown note 9')
    expect(api.writes).toEqual([])

    const unknown = await call('update_note', { id: 9, title: 'B' })
    expect(unknown.content[0].text).toBe('NexTask refused the request (404): Note non trouvée')
  })
})
