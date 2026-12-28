import { describe, expect, test } from 'vitest'
import type { RecurrenceInput } from '@core/shared/recurrence.constants'
import type { Locale } from '@core/shared/settings.constants'
import { type QuickAddContext, parseQuickAdd } from '../../src/renderer/utils/quickAddParser.helper'

/**
 * Tests unitaires de la lecture d'une saisie de l'ajout rapide : dates, heures,
 * répétitions et tags dans les cinq langues, faux positifs, dates impossibles
 * et éléments écartés.
 */

/**
 * Date en heure locale (Europe/Paris, cf. vitest.config.ts), mois de 1 à 12.
 * @param year Année
 * @param month Mois (1 à 12)
 * @param day Jour
 * @param hours Heures
 * @param minutes Minutes
 */
function local(year: number, month: number, day: number, hours = 9, minutes = 0): Date {
  return new Date(year, month - 1, day, hours, minutes)
}

// Jeudi 15 octobre 2026, 10:30
const NOW = local(2026, 10, 15, 10, 30)

/**
 * Lit une saisie, en français le 15 octobre 2026 par défaut.
 * @param text Saisie
 * @param context Contexte remplacé
 */
function parse(text: string, context: Partial<QuickAddContext> = {}) {
  return parseQuickAdd(text, { locale: 'fr', now: NOW, tagNames: [], dismissed: new Set(), ...context })
}

/**
 * Règle attendue, avec les champs communs à toutes.
 * @param rule Champs propres à la règle
 */
function rule(rule: Pick<RecurrenceInput, 'frequency'> & Partial<RecurrenceInput>): RecurrenceInput {
  return { anchor: 'schedule', interval: 1, endType: 'never', skipIfPending: true, leadDays: 0, ...rule }
}

test('titre, date, heure et tag, avec leur place dans la saisie', () => {
  const entry = parse('Appeler le garage demain 14h #perso')

  expect(entry).toMatchObject({
    title: 'Appeler le garage',
    startDate: local(2026, 10, 16, 14),
    tags: ['perso'],
    recurrence: null,
  })
  expect(entry.fragments).toEqual([
    { kind: 'date', key: 'date:demain', source: 'demain', start: 18, end: 24 },
    { kind: 'time', key: 'time:14h', source: '14h', start: 25, end: 28 },
    { kind: 'tag', key: 'tag:perso', source: '#perso', start: 29, end: 35, tag: 'perso' },
  ])
})

test('une saisie sans rien à reconnaître est le titre, tel quel', () => {
  expect(parse('  Acheter  du pain ')).toEqual({
    title: 'Acheter  du pain',
    startDate: null,
    tags: [],
    recurrence: null,
    fragments: [],
  })
})

describe('dates, à 09:00 sans heure', () => {
  const cases: Record<Locale, [string, Date][]> = {
    fr: [
      ['demain', local(2026, 10, 16)],
      ['après-demain', local(2026, 10, 17)],
      ['apres demain', local(2026, 10, 17)],
      ['lundi', local(2026, 10, 19)],
      ['lundi prochain', local(2026, 10, 19)],
      ['jeudi', local(2026, 10, 22)],
      ['dans 3 jours', local(2026, 10, 18)],
      ['dans une semaine', local(2026, 10, 22)],
      ['dans 2 semaines', local(2026, 10, 29)],
      ['dans 2 mois', local(2026, 12, 15)],
      ['le 12/11', local(2026, 11, 12)],
      ['le 12/03', local(2027, 3, 12)],
      ['le 05/11/2027', local(2027, 11, 5)],
      ['2027-03-15', local(2027, 3, 15)],
      ['le 1er mars', local(2027, 3, 1)],
      ['le 15 decembre', local(2026, 12, 15)],
      ['samedi 17 octobre', local(2026, 10, 17)],
      ['à partir de lundi', local(2026, 10, 19)],
    ],
    en: [
      ['tomorrow', local(2026, 10, 16)],
      ['the day after tomorrow', local(2026, 10, 17)],
      ['monday', local(2026, 10, 19)],
      ['next Monday', local(2026, 10, 19)],
      ['on friday', local(2026, 10, 16)],
      ['in 3 days', local(2026, 10, 18)],
      ['in a week', local(2026, 10, 22)],
      ['3/15', local(2027, 3, 15)],
      ['11/12/2026', local(2026, 11, 12)],
      ['2027-03-15', local(2027, 3, 15)],
      ['March 15', local(2027, 3, 15)],
      ['on the 15th of March', local(2027, 3, 15)],
      ['Dec 1st, 2026', local(2026, 12, 1)],
      ['monday, October 19', local(2026, 10, 19)],
    ],
    es: [
      ['mañana', local(2026, 10, 16)],
      ['manana', local(2026, 10, 16)],
      ['pasado mañana', local(2026, 10, 17)],
      ['el lunes', local(2026, 10, 19)],
      ['el próximo lunes', local(2026, 10, 19)],
      ['el lunes que viene', local(2026, 10, 19)],
      ['en 3 días', local(2026, 10, 18)],
      ['dentro de 2 semanas', local(2026, 10, 29)],
      ['el 15/3', local(2027, 3, 15)],
      ['el 15 de marzo', local(2027, 3, 15)],
      ['15 de noviembre de 2027', local(2027, 11, 15)],
    ],
    pt: [
      ['amanhã', local(2026, 10, 16)],
      ['depois de amanhã', local(2026, 10, 17)],
      ['segunda-feira', local(2026, 10, 19)],
      ['segunda', local(2026, 10, 19)],
      ['na segunda', local(2026, 10, 19)],
      ['na próxima segunda', local(2026, 10, 19)],
      ['segunda que vem', local(2026, 10, 19)],
      ['no sábado', local(2026, 10, 17)],
      ['em 3 dias', local(2026, 10, 18)],
      ['daqui a 2 semanas', local(2026, 10, 29)],
      ['dia 15/3', local(2027, 3, 15)],
      ['15 de março', local(2027, 3, 15)],
    ],
    zh: [
      ['明天', local(2026, 10, 16)],
      ['后天', local(2026, 10, 17)],
      ['大后天', local(2026, 10, 18)],
      ['周一', local(2026, 10, 19)],
      ['星期天', local(2026, 10, 18)],
      ['下周一', local(2026, 10, 19)],
      ['下周五', local(2026, 10, 23)],
      ['3天后', local(2026, 10, 18)],
      ['两周后', local(2026, 10, 29)],
      ['十天后', local(2026, 10, 25)],
      ['3月15日', local(2027, 3, 15)],
      ['2027年3月15号', local(2027, 3, 15)],
      ['3/15', local(2027, 3, 15)],
    ],
  }

  for (const [locale, dates] of Object.entries(cases) as [Locale, [string, Date][]][]) {
    test.each(dates)(`${locale} : « %s »`, (text, date) => {
      const entry = parse(`Garage ${text}`, { locale })
      expect(entry.title).toBe('Garage')
      expect(entry.startDate).toEqual(date)
      expect(entry.fragments).toHaveLength(1)
    })
  }

  test("aujourd'hui, l'heure pleine suivante une fois 09:00 passé", () => {
    expect(parse("Payer aujourd'hui").startDate).toEqual(local(2026, 10, 15, 11))
    expect(parse('Payer aujourd’hui').startDate).toEqual(local(2026, 10, 15, 11))
    expect(parse('Pay today', { locale: 'en' }).startDate).toEqual(local(2026, 10, 15, 11))
    expect(parse('Pagar hoy', { locale: 'es' }).startDate).toEqual(local(2026, 10, 15, 11))
    expect(parse('Pagar hoje', { locale: 'pt' }).startDate).toEqual(local(2026, 10, 15, 11))
    expect(parse('今天交房租', { locale: 'zh' })).toMatchObject({ title: '交房租', startDate: local(2026, 10, 15, 11) })
  })

  test('chinois sans espaces', () => {
    expect(parse('和小王明天开会', { locale: 'zh' })).toMatchObject({
      title: '和小王开会',
      startDate: local(2026, 10, 16),
    })
    expect(parse('从明天开始跑步', { locale: 'zh' })).toMatchObject({ title: '跑步', startDate: local(2026, 10, 16) })
  })

  test('en début de saisie, la ponctuation qui suivait est retirée', () => {
    expect(parse('Demain : appeler Léa')).toMatchObject({ title: 'appeler Léa', startDate: local(2026, 10, 16) })
    expect(parse('Courses (demain)').title).toBe('Courses')
  })

  test('la première date est retenue, les autres restent dans le titre', () => {
    expect(parse('Regarder lundi demain')).toMatchObject({
      title: 'Regarder demain',
      startDate: local(2026, 10, 19),
    })
  })

  test("fins de mois et d'année", () => {
    const newYearsEve = local(2026, 12, 31, 15)
    expect(parse('Payer demain', { now: newYearsEve }).startDate).toEqual(local(2027, 1, 1))
    expect(parse('Payer le 31/12', { now: newYearsEve }).startDate).toEqual(local(2026, 12, 31, 16))
    expect(parse('Payer dans 1 mois', { now: local(2027, 1, 31, 15) }).startDate).toEqual(local(2027, 2, 28))
    expect(parse('Payer le 29/02', { now: local(2027, 10, 1) }).startDate).toEqual(local(2028, 2, 29))
  })
})

describe('heures', () => {
  const cases: [Locale, string, Date][] = [
    ['fr', '14h', local(2026, 10, 15, 14)],
    ['fr', '14h30', local(2026, 10, 15, 14, 30)],
    ['fr', '14 h 30', local(2026, 10, 15, 14, 30)],
    ['fr', 'à 14:30', local(2026, 10, 15, 14, 30)],
    ['fr', '2pm', local(2026, 10, 15, 14)],
    ['fr', 'à midi', local(2026, 10, 15, 12)],
    ['fr', 'à 9h', local(2026, 10, 16)],
    ['fr', '10:30', local(2026, 10, 16, 10, 30)],
    ['fr', 'demain matin', local(2026, 10, 16)],
    ['fr', 'demain soir à 8h', local(2026, 10, 16, 20)],
    ['fr', "lundi à 3h de l'après-midi", local(2026, 10, 19, 15)],
    ['fr', "aujourd'hui à 8h", local(2026, 10, 15, 8)],
    ['en', '2pm', local(2026, 10, 15, 14)],
    ['en', 'at 2:30 p.m.', local(2026, 10, 15, 14, 30)],
    ['en', '12am', local(2026, 10, 16, 0)],
    ['en', '12pm', local(2026, 10, 15, 12)],
    ['en', 'tomorrow 14h', local(2026, 10, 16, 14)],
    ['en', 'tomorrow at noon', local(2026, 10, 16, 12)],
    ['en', 'tomorrow afternoon', local(2026, 10, 16, 14)],
    ['es', 'a las 14:30', local(2026, 10, 15, 14, 30)],
    ['es', 'mañana a las 5 de la tarde', local(2026, 10, 16, 17)],
    ['es', 'mañana a las 5', local(2026, 10, 16, 5)],
    ['es', 'mañana por la mañana', local(2026, 10, 16)],
    ['pt', 'às 14h30', local(2026, 10, 15, 14, 30)],
    ['pt', 'amanhã às 8h da noite', local(2026, 10, 16, 20)],
    ['pt', 'amanhã de manhã', local(2026, 10, 16)],
    ['pt', 'sexta às 15h', local(2026, 10, 16, 15)],
    ['zh', '14点', local(2026, 10, 15, 14)],
    ['zh', '下午2点', local(2026, 10, 15, 14)],
    ['zh', '下午两点半', local(2026, 10, 15, 14, 30)],
    ['zh', '明天下午2点', local(2026, 10, 16, 14)],
    ['zh', '明天早上', local(2026, 10, 16)],
    ['zh', '晚上8：30', local(2026, 10, 15, 20, 30)],
    ['zh', '周一三点', local(2026, 10, 19, 3)],
  ]

  test.each(cases)('%s : « %s »', (locale, text, date) => {
    expect(parse(`Garage ${text}`, { locale })).toMatchObject({ title: 'Garage', startDate: date })
  })

  test('date et heure séparées dans la saisie', () => {
    expect(parse('Demain appeler le garage à 14h')).toMatchObject({
      title: 'appeler le garage',
      startDate: local(2026, 10, 16, 14),
    })
  })
})

describe('répétitions', () => {
  const daily = rule({ frequency: 'daily' })
  const monthly = rule({ frequency: 'monthly', monthlyMode: 'dayOfMonth' })
  const yearly = rule({ frequency: 'yearly' })
  const weekly = (...weekdays: number[]) => rule({ frequency: 'weekly', weekdays })
  // Sans jour nommé, la série prend celui de sa première date (vendredi 16)
  const everyTwoWeeks = rule({ frequency: 'weekly', interval: 2, weekdays: [5] })
  const friday = local(2026, 10, 16)
  const monday = local(2026, 10, 19)

  const cases: [Locale, string, RecurrenceInput, Date][] = [
    ['fr', 'tous les jours', daily, friday],
    ['fr', 'chaque jour à 18h', daily, local(2026, 10, 15, 18)],
    ['fr', 'tous les 3 jours', rule({ frequency: 'daily', interval: 3 }), friday],
    ['fr', 'tous les lundis', weekly(1), monday],
    ['fr', 'chaque lundi à 18h', weekly(1), local(2026, 10, 19, 18)],
    ['fr', 'tous les jeudis à 18h', weekly(4), local(2026, 10, 15, 18)],
    ['fr', 'tous les jeudis', weekly(4), local(2026, 10, 22)],
    ['fr', 'tous les lundis et jeudis', weekly(1, 4), monday],
    ['fr', 'tous les jours ouvrés', weekly(1, 2, 3, 4, 5), friday],
    ['fr', 'toutes les semaines', weekly(5), friday],
    ['fr', 'toutes les deux semaines', everyTwoWeeks, friday],
    ['fr', 'tous les mois', monthly, friday],
    ['fr', 'chaque année', yearly, friday],
    ['fr', 'tous les mois à partir du 1er novembre', monthly, local(2026, 11, 1)],
    ['fr', 'chaque année le 3 mars', yearly, local(2027, 3, 3)],
    // Le 1er novembre 2026 est un dimanche
    ['fr', 'tous les lundis à partir du 1er novembre', weekly(1), local(2026, 11, 2)],
    ['en', 'every day at 6pm', daily, local(2026, 10, 15, 18)],
    ['en', 'every monday', weekly(1), monday],
    ['en', 'every Monday and Friday', weekly(1, 5), friday],
    ['en', 'every weekday', weekly(1, 2, 3, 4, 5), friday],
    ['en', 'every 2 weeks', everyTwoWeeks, friday],
    ['en', 'every other week', everyTwoWeeks, friday],
    ['en', 'every month', monthly, friday],
    ['en', 'every year', yearly, friday],
    ['es', 'todos los días', daily, friday],
    ['es', 'todos los lunes', weekly(1), monday],
    ['es', 'cada sábado', weekly(6), local(2026, 10, 17)],
    ['es', 'cada 2 semanas', everyTwoWeeks, friday],
    ['es', 'todos los meses', monthly, friday],
    ['es', 'cada año', yearly, friday],
    ['pt', 'todos os dias', daily, friday],
    ['pt', 'toda segunda', weekly(1), monday],
    ['pt', 'todas as segundas-feiras', weekly(1), monday],
    ['pt', 'a cada 2 semanas', everyTwoWeeks, friday],
    ['pt', 'todo mês', monthly, friday],
    ['pt', 'todo ano', yearly, friday],
    ['zh', '每天', daily, friday],
    ['zh', '每周一', weekly(1), monday],
    ['zh', '每周一三五', weekly(1, 3, 5), friday],
    ['zh', '每周一次', weekly(5), friday],
    ['zh', '每两周', everyTwoWeeks, friday],
    ['zh', '每个工作日', weekly(1, 2, 3, 4, 5), friday],
    ['zh', '每月', monthly, friday],
    ['zh', '每年3月15日', yearly, local(2027, 3, 15)],
  ]

  test.each(cases)('%s : « %s »', (locale, text, recurrence, startDate) => {
    const entry = parse(`Garage ${text}`, { locale })
    expect(entry.title).toBe('Garage')
    expect(entry.recurrence).toEqual(recurrence)
    expect(entry.startDate).toEqual(startDate)
  })

  test.each(['Garage tous les 0 jours', 'Garage tous les 100 jours'])('intervalle hors limites : « %s »', (text) => {
    expect(parse(text)).toMatchObject({ title: text, startDate: null, recurrence: null })
  })
})

describe('textes laissés dans le titre', () => {
  const cases: [Locale, string][] = [
    // Date rattachée à un nom
    ['fr', 'Préparer la réunion de lundi'],
    ['fr', 'Préparer la réunion de lundi à 14h'],
    ['fr', 'Relire le compte rendu du 12/11'],
    ['fr', "Relire le mail d'aujourd'hui"],
    ['fr', 'Finir le dossier pour demain'],
    ['fr', 'Bilan lundi dernier'],
    ['fr', 'Réserver la salle de 14h à 16h'],
    ['fr', 'Rapport de tous les lundis'],
    ['en', 'Write the report of monday'],
    ['en', 'Finish the slides before friday'],
    ['en', "Prepare today's meeting"],
    ['en', 'Review last monday'],
    ['es', 'Preparar la reunión del lunes'],
    ['es', 'Revisar las notas de la mañana'],
    ['pt', 'Preparar a reunião de segunda'],
    ['zh', '准备周一的会议'],
    ['zh', '回顾上周一'],
    // Mots et nombres qui n'en sont pas une
    ['fr', 'Planning des lundis'],
    ['fr', 'Faire 2h de sport'],
    ['fr', 'Faire 2h vélo'],
    ['fr', 'Regarder un film 1h30'],
    ['fr', 'Acheter 1/2 baguette'],
    ['en', 'Buy 3/4 cup of milk'],
    ['fr', 'Support 24/7'],
    ['fr', 'Publier la version 1.4.12'],
    ['fr', 'Salle A14h'],
    ['fr', 'Inviter 10-12 personnes'],
    ['en', 'Work 2h on the slides'],
    ['en', 'Watch Mondayish'],
    ['es', 'Invitar a las 5 personas'],
    ['pt', 'Ler segunda parte'],
    ['pt', 'Pagar todo dia 5'],
    ['zh', '写3点建议'],
    ['zh', '早一点回家'],
    ['zh', '每月15号交房租'],
    // Dates et heures impossibles, ou passées
    ['fr', 'Payer le 31/02'],
    ['fr', 'Payer le 30 février'],
    ['fr', 'Payer lundi 31 février'],
    ['fr', 'Payer le 12/13'],
    ['fr', 'Payer le 29/02'],
    ['fr', 'Payer la facture 12/03/2020'],
    ['fr', 'Payer à 25h'],
    ['fr', 'Payer à 14:75'],
    ['en', 'Pay 13/12'],
    ['zh', '交房租 2月30日'],
  ]

  test.each(cases)('%s : « %s »', (locale, text) => {
    expect(parse(text, { locale })).toEqual({
      title: text,
      startDate: null,
      tags: [],
      recurrence: null,
      fragments: [],
    })
  })
})

describe('tags', () => {
  test('tag existant, sans tenir compte de la casse ni des accents', () => {
    expect(parse('Signer #ecole', { tagNames: ['École'] })).toMatchObject({ title: 'Signer', tags: ['École'] })
    expect(parse('Signer #côté', { tagNames: ['cote', 'côté'] }).tags).toEqual(['côté'])
  })

  test('tag existant avec des espaces, le plus long', () => {
    const tagNames = ['Projet', 'Projet Alpha']
    expect(parse('Relire #projet alpha demain', { tagNames })).toMatchObject({
      title: 'Relire',
      tags: ['Projet Alpha'],
      startDate: local(2026, 10, 16),
    })
    expect(parse('Relire #projet alphabet', { tagNames })).toMatchObject({
      title: 'Relire alphabet',
      tags: ['Projet'],
    })
  })

  test('mot inconnu : nouveau tag, sans la ponctuation qui suit', () => {
    expect(parse('Relire #persos', { tagNames: ['perso'] }).tags).toEqual(['persos'])
    expect(parse('Appeler #perso, vite')).toMatchObject({ title: 'Appeler, vite', tags: ['perso'] })
    expect(parse('开会#工作', { locale: 'zh' })).toMatchObject({ title: '开会', tags: ['工作'] })
  })

  test('un tag répété ne compte qu’une fois, tel que saisi en premier', () => {
    expect(parse('Relire #perso #Perso')).toMatchObject({ title: 'Relire', tags: ['perso'] })
  })

  test('un tag n’est jamais lu comme une date', () => {
    expect(parse('Relire #lundi')).toMatchObject({ title: 'Relire', tags: ['lundi'], startDate: null })
  })

  test.each(['Corriger #123', 'Apprendre le C# avancé', 'Lire page#ancre', 'Relire #', `Relire #${'a'.repeat(31)}`])(
    'pas un tag : « %s »',
    (text) => {
      expect(parse(text, { tagNames: ['123'] })).toMatchObject({ title: text, tags: [], fragments: [] })
    },
  )
})

describe('éléments écartés', () => {
  test('la date écartée reste dans le titre, l’heure est gardée', () => {
    expect(parse('Relire demain 14h', { dismissed: new Set(['date:demain']) })).toMatchObject({
      title: 'Relire demain',
      startDate: local(2026, 10, 15, 14),
    })
  })

  test('tout écarter rend la saisie telle quelle', () => {
    const text = 'Relire tous les lundis à 14h #perso'
    const dismissed = new Set(parse(text).fragments.map((fragment) => fragment.key))
    expect(dismissed.size).toBe(3)
    expect(parse(text, { dismissed })).toEqual({
      title: text,
      startDate: null,
      tags: [],
      recurrence: null,
      fragments: [],
    })
  })

  test('la date suivante prend la place de celle écartée', () => {
    expect(parse('Regarder lundi demain', { dismissed: new Set(['date:lundi']) })).toMatchObject({
      title: 'Regarder lundi',
      startDate: local(2026, 10, 16),
    })
  })
})

test('sans autre texte, le titre est vide', () => {
  expect(parse('Demain 14h #perso')).toMatchObject({ title: '', startDate: local(2026, 10, 16, 14), tags: ['perso'] })
  expect(parse('').title).toBe('')
})
