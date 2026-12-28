import {
  RECURRENCE_FREQUENCIES,
  RECURRENCE_INTERVAL_MAX,
  type RecurrenceFrequency,
} from '@core/shared/recurrence.constants'
import { isoWeekday, startOfLocalDay } from '@core/shared/recurrence.helper'
import type { Locale } from '@core/shared/settings.constants'

/**
 * Tournures reconnues par l'ajout rapide dans chaque langue : dates, heures et
 * répétitions (« demain », « 14h30 », « tous les lundis »), lues sur un texte
 * en minuscules et sans accents (cf. quickAddParser.helper).
 *
 * Les quatre langues à alphabet latin partagent les mêmes règles, construites
 * depuis leur vocabulaire. Le chinois, sans espaces entre les mots, a les siennes.
 */

/** Heure locale. */
export interface ClockTime {
  hours: number
  minutes: number
}

/** Répétition reconnue, `weekdays` (jours ISO) absent si la saisie n'en nomme aucun. */
export interface RepeatRule {
  frequency: RecurrenceFrequency
  interval: number
  weekdays?: number[]
}

/**
 * Règle de reconnaissance. `read` donne la valeur du texte trouvé, `null` s'il
 * a la bonne forme mais une valeur impossible (« 31/02 »), et `undefined` si ce
 * n'en est finalement pas un (« 24/7 »).
 */
export interface GrammarRule<T> {
  pattern: RegExp
  read: (match: RegExpMatchArray, now: Date) => T | null | undefined
  // Reconnue seulement juste après une date ou une répétition (« demain matin »)
  afterDate?: boolean
}

/** Règles d'une langue. */
export interface Grammar {
  recurrences: GrammarRule<RepeatRule>[]
  dates: GrammarRule<Date>[]
  times: GrammarRule<ClockTime>[]
  // Texte avant ou après une date qui la rattache au reste du titre (« la réunion de lundi »)
  tiedBefore: RegExp
  tiedAfter: RegExp
}

/** Moment de la journée, qui précise une heure ou en donne une par défaut. */
type DayPart = 'dawn' | 'morning' | 'noon' | 'afternoon' | 'evening'

/** Groupes nommés d'une expression, absents s'ils n'ont rien capturé. */
type Groups = Record<string, string | undefined>

/** Vocabulaire d'une langue à alphabet latin, en fragments d'expressions régulières. */
interface LatinVocabulary {
  dateLead: string // mots absorbés avec la date (« le », « à partir du »), espace final compris
  relativeDays: string[] // aujourd'hui, demain, après-demain
  delay: string // « dans », avant un nombre de jours ou de semaines
  weekdays: string[] // du lundi au dimanche
  repeatedWeekdays: string[] // les mêmes, au singulier ou au pluriel (« tous les lundis »)
  weekdaySuffix: string // « prochain »
  // Écarte un jour qui n'en est pas un (« segunda » veut aussi dire « deuxième »)
  isWeekday?: (match: RegExpMatchArray) => boolean
  months: string[]
  monthFirst: boolean // mois avant le jour : « March 15 », « 3/15 »
  numbers: Record<string, number>
  units: Record<RecurrenceFrequency, string>
  every: string // « tous les », « chaque »
  alternate?: string // « other », un sur deux
  workingDays: string // « tous les jours ouvrés »
  and: string
  unitGuard?: string // suite qui interdit une répétition par unité
  timeLead: string // « à », « vers »
  notDuration: string // suite qui fait d'une heure une durée (« 2h de marche »)
  parts: Partial<Record<DayPart, string>>
  partAfterTime: string // « du soir », avec le moment dans {part}
  partAfterDate: string // « au matin », avec le moment dans {part}
  noon: string
  extraTimes?: GrammarRule<ClockTime>[]
  bareHours: boolean // « 9h » seul est une heure, sinon seulement à partir de 13h ou après « at »
  tiedBefore: string
  tiedAfter: string
}

// Début et fin d'un mot entier : ni dans un mot, ni dans une URL, une version ou un intervalle
const BEFORE = String.raw`(?<![\p{L}\p{N}_#@/\\.:=-])`
const AFTER = String.raw`(?![\p{L}\p{N}_'/\\-])(?![.:,]\d)`

// Même chose en chinois, où seuls les chiffres et les lettres latines ont besoin de limites
const ZH_BEFORE = String.raw`(?<![\p{Script=Latin}\d./:=_-](?=\d))`
const ZH_AFTER = String.raw`(?!(?<=[\p{Script=Latin}\d])(?:[\p{Script=Latin}\d/_-]|[.:]\d))`

// « 14h », « 14h30 », « 14 h 30 », « 14:30 », « 2pm », « 2:30 p.m. »
const CLOCK =
  String.raw`(?<h>\d{1,2})(?:\sh\s(?<m1>\d{2})|\s?h(?<m2>\d{2})?` +
  String.raw`|:(?<m3>\d{2})(?:\s?(?<ap1>[ap])\.?\s?m\.?)?|\s?(?<ap2>[ap])\.?\s?m\.?)`

// « 15/03 », « 15/03/2027 », « 15-03-2027 », « 15.03.2027 »
const NUMERIC_DATE = String.raw`(?<a>\d{1,2})(?<sep>[/.-])(?<b>\d{1,2})(?:\k<sep>(?<y>\d{4}|\d{2}))?`
const ISO_DATE = String.raw`(?<y>\d{4})(?<sep>[/-])(?<m>\d{1,2})\k<sep>(?<d>\d{1,2})`

// Heure d'un moment de la journée donné sans heure (« demain matin »)
const PART_HOURS: Partial<Record<DayPart, number>> = { morning: 9, noon: 12, afternoon: 14, evening: 19 }

// Première heure du soir écrite sur douze heures (« 8h du soir »)
const EVENING_START = 5

const WORKING_DAYS = [1, 2, 3, 4, 5]

// « 1/2 baguette », « 3/4 du dossier »
const FRACTION = /^(?:1\/[2-4]|2\/3|3\/4)$/

// En dessous, « 2h » ou « 1h30 » sans « à » est plus souvent une durée (« Faire 2h vélo »)
const FIRST_BARE_HOUR = 7

/** Groupes nommés d'un texte trouvé. */
function groupsOf(match: RegExpMatchArray): Groups {
  return match.groups ?? {}
}

/** Expression globale, telle que l'attend `matchAll`. */
function pattern(source: string): RegExp {
  return new RegExp(source, 'gu')
}

/** Alternative de plusieurs fragments. */
function anyOf(fragments: string[]): string {
  return `(?:${fragments.join('|')})`
}

/** Rang du fragment qui correspond à tout le texte, -1 si aucun. */
function indexIn(fragments: string[], text: string): number {
  return fragments.findIndex((fragment) => new RegExp(`^(?:${fragment})$`, 'u').test(text))
}

/** Jour décalé de `days` jours, à minuit. */
function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
}

/** Jour décalé de `months` mois, à minuit, ramené au dernier jour des mois trop courts. */
function addMonths(date: Date, months: number): Date {
  const lastDay = new Date(date.getFullYear(), date.getMonth() + months + 1, 0).getDate()
  return new Date(date.getFullYear(), date.getMonth() + months, Math.min(date.getDate(), lastDay))
}

/** Jour du calendrier, ou null s'il n'existe pas (31 février). */
function existingDay(year: number, month: number, day: number): Date | null {
  const date = new Date(year, month - 1, day)
  return date.getMonth() === month - 1 && date.getDate() === day ? date : null
}

/**
 * Jour d'une date écrite. Sans année, c'est la prochaine fois que ce jour
 * arrive, cette année ou la suivante. Une année donnée ne ramène pas dans le passé.
 */
function writtenDay(now: Date, day: number, month: number, yearText?: string): Date | null {
  const today = startOfLocalDay(now)
  if (yearText !== undefined) {
    const year = Number(yearText) + (yearText.length === 2 ? 2000 : 0)
    const date = existingDay(year, month, day)
    return date && date >= today ? date : null
  }

  const thisYear = existingDay(now.getFullYear(), month, day)
  return thisYear && thisYear >= today ? thisYear : existingDay(now.getFullYear() + 1, month, day)
}

/** Prochain jour de la semaine, à sept jours si c'est aujourd'hui (cf. quickStartDate). */
function nextWeekday(now: Date, weekday: number): Date {
  return addDays(now, (weekday - isoWeekday(now) + 7) % 7 || 7)
}

/** Heure valable, ou null. */
function clock(hours: number, minutes = 0): ClockTime | null {
  return hours <= 23 && minutes <= 59 ? { hours, minutes } : null
}

/** Heure sur 24 heures d'une heure suivie ou précédée d'un moment (« 8h du soir »), null si les deux se contredisent. */
function hoursInPart(hours: number, part: DayPart): number | null {
  if (hours > 12) return hours
  switch (part) {
    case 'dawn':
      return hours % 12
    case 'noon':
      return hours <= 3 ? hours + 12 : hours
    case 'afternoon':
      return hours === 12 ? 12 : hours + 12
    case 'evening':
      return hours >= EVENING_START && hours < 12 ? hours + 12 : null
    default:
      return hours
  }
}

/** Heure d'un texte trouvé par `CLOCK`, avec le moment de la journée qui l'accompagne. */
function readClock(groups: Groups, part?: DayPart): ClockTime | null {
  const minutes = Number(groups.m1 ?? groups.m2 ?? groups.m3 ?? 0)
  const hours = Number(groups.h)
  const meridiem = groups.ap1 ?? groups.ap2

  if (meridiem) {
    const noonOffset = meridiem === 'p' ? 12 : 0
    return hours >= 1 && hours <= 12 ? clock((hours % 12) + noonOffset, minutes) : null
  }
  const exact = part ? hoursInPart(hours, part) : hours
  return exact === null ? null : clock(exact, minutes)
}

/** Heure par défaut d'un moment de la journée. */
function partClock(part: DayPart | undefined): ClockTime | undefined {
  const hours = part && PART_HOURS[part]
  return hours === undefined ? undefined : { hours, minutes: 0 }
}

/** Règle des dates en chiffres, jour ou mois d'abord selon la langue. */
function readNumericDate(monthFirst: boolean) {
  return (match: RegExpMatchArray, now: Date): Date | null | undefined => {
    const { a, b, sep, y } = groupsOf(match)
    // Tirets et points : seulement avec l'année entière (« 10-12 personnes », version « 1.4.12 »)
    if (sep !== '/' && y?.length !== 4) return undefined
    if (`${a}/${b}` === '24/7' && !y) return undefined
    // Fraction courante, sauf derrière un mot qui en fait une date (« le 1/2 »)
    if (FRACTION.test(match[0])) return undefined
    const [day, month] = monthFirst ? [b, a] : [a, b]
    return writtenDay(now, Number(day), Number(month), y)
  }
}

/** Date ISO (`2027-03-15`). */
function readIsoDate(match: RegExpMatchArray, now: Date): Date | null {
  const { y, m, d } = groupsOf(match)
  return writtenDay(now, Number(d), Number(m), y)
}

/** Fréquence de l'unité trouvée, les unités ayant chacune leur groupe. */
function frequencyOf(groups: Groups): RecurrenceFrequency {
  return RECURRENCE_FREQUENCIES.find((frequency) => groups[frequency] !== undefined) ?? 'daily'
}

/** Jour situé dans `count` jours, semaines, mois ou années. */
function delayedDay(now: Date, count: number, frequency: RecurrenceFrequency): Date | null {
  if (count < 1) return null
  switch (frequency) {
    case 'daily':
      return addDays(now, count)
    case 'weekly':
      return addDays(now, count * 7)
    case 'monthly':
      return addMonths(now, count)
    case 'yearly':
      return addMonths(now, count * 12)
  }
}

/** Répétition d'une unité, ou null pour un intervalle hors limites. */
function repeatEvery(frequency: RecurrenceFrequency, interval: number): RepeatRule | null {
  return interval >= 1 && interval <= RECURRENCE_INTERVAL_MAX ? { frequency, interval } : null
}

/** Répétition chaque semaine, à des jours donnés. */
function repeatOn(weekdays: number[]): RepeatRule {
  return { frequency: 'weekly', interval: 1, weekdays: [...new Set(weekdays)].sort((a, b) => a - b) }
}

/** Unités de temps, chacune dans un groupe au nom de sa fréquence. */
function unitsPattern(units: Record<RecurrenceFrequency, string>): string {
  return anyOf(RECURRENCE_FREQUENCIES.map((frequency) => `(?<${frequency}>${units[frequency]})`))
}

/** Dates d'une langue à alphabet latin. */
function latinDates(words: LatinVocabulary): GrammarRule<Date>[] {
  const weekday = anyOf(words.weekdays)
  // Jour de la semaine facultatif devant une date complète (« lundi 15 mars »)
  const lead = String.raw`${BEFORE}(?:${words.dateLead})(?:${weekday},?\s+(?:(?:le|the|el|dia)\s+)?)?`
  const month = String.raw`(?<month>${words.months.join('|')})\.?`
  const year = String.raw`(?:,?\s+(?:del?\s+)?(?<y>20\d{2}))?`
  const readNamedMonth = (match: RegExpMatchArray, now: Date) => {
    const { d, month: name, y } = groupsOf(match)
    return writtenDay(now, Number(d), indexIn(words.months, name ?? '') + 1, y)
  }

  const rules: GrammarRule<Date>[] = [
    { pattern: pattern(`${lead}${ISO_DATE}${AFTER}`), read: readIsoDate },
    { pattern: pattern(`${lead}${NUMERIC_DATE}${AFTER}`), read: readNumericDate(words.monthFirst) },
    {
      pattern: pattern(
        String.raw`${lead}(?<d>\d{1,2})(?:er|o|st|nd|rd|th)?\s+(?:(?:de|of)\s+)?${month}${year}${AFTER}`,
      ),
      read: readNamedMonth,
    },
    ...words.relativeDays.map((day, offset) => ({
      pattern: pattern(`${BEFORE}(?:${words.dateLead})(?:${day})${AFTER}`),
      read: (_match: RegExpMatchArray, now: Date) => addDays(now, offset),
    })),
    {
      pattern: pattern(
        String.raw`${BEFORE}(?:${words.delay})\s+(?<n>\d{1,3}|${Object.keys(words.numbers).join('|')})\s+${unitsPattern(words.units)}${AFTER}`,
      ),
      read: (match, now) => {
        const groups = groupsOf(match)
        return delayedDay(now, countOf(words, groups.n), frequencyOf(groups))
      },
    },
    {
      pattern: pattern(`${BEFORE}(?:${words.dateLead})(?<weekday>${weekday})(?:${words.weekdaySuffix})?${AFTER}`),
      read: (match, now) => {
        if (words.isWeekday && !words.isWeekday(match)) return undefined
        return nextWeekday(now, indexIn(words.weekdays, groupsOf(match).weekday ?? '') + 1)
      },
    },
  ]
  if (words.monthFirst) {
    rules.push({
      pattern: pattern(String.raw`${lead}${month}\s+(?<d>\d{1,2})(?:st|nd|rd|th)?${year}${AFTER}`),
      read: readNamedMonth,
    })
  }
  return rules
}

/** Nombre écrit en chiffres ou en lettres, 1 s'il est absent. */
function countOf(words: LatinVocabulary, text: string | undefined): number {
  if (text === undefined) return 1
  if (text === words.alternate) return 2
  return words.numbers[text] ?? Number(text)
}

/** Répétitions d'une langue à alphabet latin. */
function latinRecurrences(words: LatinVocabulary): GrammarRule<RepeatRule>[] {
  const weekday = anyOf(words.repeatedWeekdays)
  const numbers = [String.raw`\d{1,3}`, ...Object.keys(words.numbers), ...(words.alternate ? [words.alternate] : [])]

  return [
    { pattern: pattern(`${BEFORE}(?:${words.workingDays})${AFTER}`), read: () => repeatOn(WORKING_DAYS) },
    {
      pattern: pattern(
        String.raw`${BEFORE}(?:${words.every})\s+(?:(?<n>${numbers.join('|')})\s+)?${unitsPattern(words.units)}${words.unitGuard ?? ''}${AFTER}`,
      ),
      read: (match) => {
        const groups = groupsOf(match)
        return repeatEvery(frequencyOf(groups), countOf(words, groups.n))
      },
    },
    {
      pattern: pattern(
        String.raw`${BEFORE}(?:${words.every})\s+(?<days>${weekday}(?:(?:\s*,\s*|\s+${words.and}\s+)${weekday})*)${AFTER}`,
      ),
      read: (match) => {
        const days = (groupsOf(match).days ?? '').matchAll(pattern(weekday))
        return repeatOn([...days].map((day) => indexIn(words.repeatedWeekdays, day[0]) + 1))
      },
    },
  ]
}

/** Heures d'une langue à alphabet latin. */
function latinTimes(words: LatinVocabulary): GrammarRule<ClockTime>[] {
  const parts = Object.keys(words.parts) as DayPart[]
  const partNames = parts.map((part) => words.parts[part] ?? '')
  const partGroup = `(?<part>${partNames.join('|')})`
  const partOf = (groups: Groups) => (groups.part === undefined ? undefined : parts[indexIn(partNames, groups.part)])
  const afterTime = words.partAfterTime.replace('{part}', partGroup)
  const afterDate = words.partAfterDate.replace('{part}', partGroup)

  return [
    {
      pattern: pattern(
        String.raw`${BEFORE}(?<lead>(?:${words.timeLead})\s+)?${CLOCK}(?:\s+${afterTime})?${AFTER}${words.notDuration}`,
      ),
      read: (match) => {
        const groups = groupsOf(match)
        const isBareHour = !groups.lead && !groups.part && /^\d+\s?h$/.test(match[0])
        if (isBareHour && !words.bareHours && Number(groups.h) < 13) return undefined
        const isBareClock = !groups.lead && !groups.part && match[0].includes('h')
        if (isBareClock && Number(groups.h) < FIRST_BARE_HOUR) return undefined
        return readClock(groups, partOf(groups))
      },
    },
    {
      // « demain matin », « demain soir à 20h »
      afterDate: true,
      pattern: pattern(String.raw`${BEFORE}${afterDate}(?:,?\s+(?:(?:${words.timeLead})\s+)?${CLOCK})?${AFTER}`),
      read: (match) => {
        const groups = groupsOf(match)
        const part = partOf(groups)
        return groups.h === undefined ? partClock(part) : readClock(groups, part)
      },
    },
    { pattern: pattern(`${BEFORE}(?:${words.noon})${AFTER}`), read: () => clock(12) },
    ...(words.extraTimes ?? []),
  ]
}

/** Règles d'une langue à alphabet latin, construites depuis son vocabulaire. */
function latinGrammar(words: LatinVocabulary): Grammar {
  return {
    recurrences: latinRecurrences(words),
    dates: latinDates(words),
    times: latinTimes(words),
    // Une apostrophe collée devant rattache toujours la date (« d'aujourd'hui », « jusqu'à 14h »)
    tiedBefore: new RegExp(String.raw`(?:^|[^\p{L}\p{N}])(?:${words.tiedBefore})\s+$|'$`, 'u'),
    tiedAfter: new RegExp(String.raw`^\s+(?:${words.tiedAfter})(?!\p{L})`, 'u'),
  }
}

const FRENCH_DAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche']

const FRENCH: LatinVocabulary = {
  dateLead: String.raw`(?:(?:a\s+partir\s+d[eu]|des)\s+)?(?:(?:le|ce)\s+)?`,
  relativeDays: [`aujourd'?hui`, 'demain', String.raw`apres[-\s]demain`],
  delay: 'dans',
  weekdays: FRENCH_DAYS,
  repeatedWeekdays: FRENCH_DAYS.map((day) => `${day}s?`),
  weekdaySuffix: String.raw`\s+prochain`,
  months: [
    'janv(?:ier)?',
    'fev(?:r(?:ier)?)?',
    'mars',
    'avr(?:il)?',
    'mai',
    'juin',
    'juil(?:let)?',
    'aout',
    'sept(?:embre)?',
    'oct(?:obre)?',
    'nov(?:embre)?',
    'dec(?:embre)?',
  ],
  monthFirst: false,
  numbers: { un: 1, une: 1, deux: 2, trois: 3, quatre: 4 },
  units: { daily: 'jours?', weekly: 'semaines?', monthly: 'mois', yearly: 'ans?|annees?' },
  every: String.raw`tous\s+les|toutes\s+les|chaque`,
  workingDays: String.raw`tous\s+les\s+jours\s+ouvr(?:es|ables)`,
  and: String.raw`et(?:\s+les?)?`,
  timeLead: String.raw`a\s+partir\s+de|des|vers|a`,
  notDuration: String.raw`(?!\s+(?:de\s|d'))`,
  parts: { morning: 'matin', noon: 'midi', afternoon: String.raw`apres[-\s]midi`, evening: 'soir' },
  partAfterTime: String.raw`(?:du\s+|de\s+l')?{part}`,
  partAfterDate: String.raw`(?:(?:dans\s+)?l'|(?:le|au|a)\s+)?{part}`,
  noon: String.raw`a\s+midi`,
  bareHours: true,
  tiedBefore:
    'de|du|depuis|avant|apres|pour|a|au|aux|entre|et|pendant|durant|en|sur|par|un|une|les|chaque|cette|jusque|fin|debut',
  tiedAfter: 'derniers?|passes?',
}

const ENGLISH_DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']

const ENGLISH: LatinVocabulary = {
  dateLead: String.raw`(?:starting\s+(?:from\s+)?)?(?:on\s+(?:the\s+)?)?(?:(?:this|next|coming)\s+)?`,
  relativeDays: ['today', 'tomorrow', String.raw`(?:the\s+)?day\s+after\s+tomorrow`],
  delay: 'in',
  weekdays: ENGLISH_DAYS,
  repeatedWeekdays: ENGLISH_DAYS.map((day) => `${day}s?`),
  weekdaySuffix: '',
  months: [
    'jan(?:uary)?',
    'feb(?:ruary)?',
    'mar(?:ch)?',
    'apr(?:il)?',
    'may',
    'june?',
    'july?',
    'aug(?:ust)?',
    'sep(?:t(?:ember)?)?',
    'oct(?:ober)?',
    'nov(?:ember)?',
    'dec(?:ember)?',
  ],
  monthFirst: true,
  numbers: { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4 },
  units: { daily: 'days?', weekly: 'weeks?', monthly: 'months?', yearly: 'years?' },
  every: 'every|each',
  alternate: 'other',
  workingDays: String.raw`(?:every|each)\s+(?:weekday|workday|working\s+day)`,
  and: '(?:and|&)',
  timeLead: String.raw`starting\s+at|at|around`,
  notDuration: String.raw`(?!\s+of\s)`,
  parts: { morning: 'morning', noon: 'noon', afternoon: 'afternoon', evening: 'evening|night' },
  partAfterTime: String.raw`(?:in\s+the|at)\s+{part}`,
  partAfterDate: String.raw`(?:(?:in\s+the|at)\s+)?{part}`,
  noon: String.raw`at\s+noon`,
  bareHours: false,
  tiedBefore:
    'of|from|since|before|after|until|till|to|by|for|than|between|and|during|within|past|last|previous|the|a|an|every|each|other',
  tiedAfter: 'ago',
}

const SPANISH_DAYS = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo']

const SPANISH: LatinVocabulary = {
  dateLead: String.raw`(?:a\s+partir\s+del?\s+)?(?:(?:el|este)\s+)?(?:proximo\s+)?(?:dia\s+)?`,
  relativeDays: ['hoy', 'manana', String.raw`pasado\s+manana`],
  delay: String.raw`dentro\s+de|en`,
  weekdays: SPANISH_DAYS,
  // Seuls samedi et dimanche ont un pluriel
  repeatedWeekdays: SPANISH_DAYS.map((day) => (day.endsWith('s') ? day : `${day}s?`)),
  weekdaySuffix: String.raw`\s+(?:proximo|que\s+viene)`,
  months: [
    'ene(?:ro)?',
    'feb(?:rero)?',
    'mar(?:zo)?',
    'abr(?:il)?',
    'mayo?',
    'jun(?:io)?',
    'jul(?:io)?',
    'ago(?:sto)?',
    'sep(?:t(?:iembre)?)?|setiembre',
    'oct(?:ubre)?',
    'nov(?:iembre)?',
    'dic(?:iembre)?',
  ],
  monthFirst: false,
  numbers: { un: 1, una: 1, dos: 2, tres: 3, cuatro: 4 },
  units: { daily: 'dias?', weekly: 'semanas?', monthly: 'mes(?:es)?', yearly: 'anos?' },
  every: String.raw`cada|todos\s+los|todas\s+las`,
  workingDays: String.raw`todos\s+los\s+dias\s+(?:laborables|habiles)`,
  and: String.raw`y(?:\s+(?:el|los))?`,
  timeLead: String.raw`a\s+partir\s+de\s+las?|sobre\s+las?|a\s+las?`,
  notDuration: String.raw`(?!\s+de\s)`,
  parts: { morning: 'manana', noon: 'mediodia', afternoon: 'tarde', evening: 'noche' },
  partAfterTime: String.raw`(?:de|por)\s+la\s+{part}`,
  partAfterDate: String.raw`(?:(?:por|en|de|a)\s+la\s+|al?\s+){part}`,
  noon: String.raw`al?\s+mediodia`,
  extraTimes: [
    {
      // « a las 5 » seul en fin de saisie, « a las 5 de la tarde » (pas « a las 5 personas »)
      pattern: pattern(
        String.raw`${BEFORE}a\s+las?\s+(?<h>\d{1,2})(?:\s+(?:de|por)\s+la\s+(?<part>manana|tarde|noche)${AFTER}|(?=\s*(?:$|[#,;!?)]|\.(?!\d))))`,
      ),
      read: (match) => {
        const groups = groupsOf(match)
        const parts: Record<string, DayPart> = { manana: 'morning', tarde: 'afternoon', noche: 'evening' }
        return readClock(groups, groups.part ? parts[groups.part] : undefined)
      },
    },
  ],
  bareHours: true,
  tiedBefore:
    'de|del|desde|para|hasta|antes|tras|por|a|al|la|las|los|un|una|entre|y|durante|en|cada|esta|sobre|todos|todas',
  tiedAfter: 'pasado',
}

// Du lundi au vendredi, « -feira » facultatif
const PORTUGUESE_WORKDAYS = ['segunda', 'terca', 'quarta', 'quinta', 'sexta']

// Ordinaux portugais qui sont aussi des jours (« segunda parte », « quinta versão »)
const PORTUGUESE_ORDINAL_DAYS = /^(?:segunda|quarta|quinta|sexta)$/

// Suite qui en fait bien un jour : fin de la saisie, ponctuation, tag, heure ou moment de la journée
const PORTUGUESE_AFTER_DAY = [
  /^\s*(?:$|[#,.;!?)])/,
  /^\s*(?:as?|pelas)\s+\d/,
  /^\s*\d{1,2}\s?[:h]/,
  /^\s*(?:de|pela)\s+manha/,
  /^\s*(?:a|da|de|pela)\s+(?:tarde|noite)/,
]

const PORTUGUESE: LatinVocabulary = {
  dateLead: String.raw`(?:a\s+partir\s+d[eao]\s+)?(?:(?:na|no|em|nesta|neste|esta|este)\s+)?(?:proxim[ao]\s+)?(?:dia\s+)?`,
  relativeDays: ['hoje', 'amanha', String.raw`depois\s+de\s+amanha`],
  delay: String.raw`daqui\s+a|dentro\s+de|em`,
  weekdays: [...PORTUGUESE_WORKDAYS.map((day) => String.raw`${day}(?:[-\s]feira)?`), 'sabado', 'domingo'],
  repeatedWeekdays: [
    ...PORTUGUESE_WORKDAYS.map((day) => String.raw`${day}s?(?:[-\s]feiras?)?`),
    'sabados?',
    'domingos?',
  ],
  weekdaySuffix: String.raw`\s+que\s+vem`,
  isWeekday: (match) => {
    const end = (match.index ?? 0) + match[0].length
    const after = (match.input ?? '').slice(end)
    return !PORTUGUESE_ORDINAL_DAYS.test(match[0]) || PORTUGUESE_AFTER_DAY.some((suite) => suite.test(after))
  },
  months: [
    'jan(?:eiro)?',
    'fev(?:ereiro)?',
    'mar(?:co)?',
    'abr(?:il)?',
    'maio?',
    'jun(?:ho)?',
    'jul(?:ho)?',
    'ago(?:sto)?',
    'set(?:embro)?',
    'out(?:ubro)?',
    'nov(?:embro)?',
    'dez(?:embro)?',
  ],
  monthFirst: false,
  numbers: { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4 },
  units: { daily: 'dias?', weekly: 'semanas?', monthly: 'mes(?:es)?', yearly: 'anos?' },
  every: String.raw`(?:a\s+)?cada|todos\s+os|todas\s+as|todo|toda`,
  workingDays: String.raw`todos\s+os\s+dias\s+uteis|todo\s+dia\s+util`,
  and: String.raw`e(?:\s+(?:as?|os?))?`,
  // Devant un numéro de jour : le 5 de chaque mois, pas tous les jours
  unitGuard: String.raw`(?!\s+\d{1,2}(?![\d:]|\s?h))`,
  timeLead: String.raw`a\s+partir\s+das|por\s+volta\s+das|pelas|as|a`,
  notDuration: String.raw`(?!\s+de\s)`,
  parts: { morning: 'manha', noon: 'meio-dia', afternoon: 'tarde', evening: 'noite' },
  partAfterTime: String.raw`da\s+{part}`,
  partAfterDate: String.raw`(?:(?:de|da|a|ao|pela)\s+)?{part}`,
  noon: String.raw`ao\s+meio-dia`,
  bareHours: true,
  tiedBefore:
    'de|da|do|das|dos|desde|para|ate|antes|apos|por|a|ao|as|o|os|um|uma|entre|e|durante|em|cada|todo|toda|todos|todas',
  tiedAfter: 'passad[ao]',
}

// Chiffres chinois, et nombres jusqu'à 99
const ZH_DIGITS = '一二三四五六七八九'
const ZH_NUMBER = String.raw`(?:\d{1,3}|[二三四五六七八九]?十[${ZH_DIGITS}]?|[两${ZH_DIGITS}])`
const ZH_WEEK = '(?:周|星期|礼拜)'
const ZH_WEEKDAYS = '一二三四五六日天'

const ZH_PARTS: Record<string, DayPart> = {
  凌晨: 'dawn',
  早上: 'morning',
  早晨: 'morning',
  上午: 'morning',
  中午: 'noon',
  下午: 'afternoon',
  傍晚: 'evening',
  晚上: 'evening',
}

/** Nombre chinois ou en chiffres (« 十五 », « 15 »). */
function chineseNumber(text: string): number {
  if (/^\d+$/.test(text)) return Number(text)
  const digit = (char: string) => (char === '两' ? 2 : ZH_DIGITS.indexOf(char) + 1)
  if (!text.includes('十')) return digit(text)

  const [tens, units] = text.split('十')
  return (tens ? digit(tens) : 1) * 10 + (units ? digit(units) : 0)
}

/** Jour ISO d'un caractère chinois (« 一 » pour lundi, « 日 » ou « 天 » pour dimanche). */
function chineseWeekday(char: string): number {
  return Math.min(ZH_WEEKDAYS.indexOf(char) + 1, 7)
}

/** Heure chinoise (« 下午两点半 », « 14点30分 »). */
function readChineseTime(match: RegExpMatchArray): ClockTime | null | undefined {
  const { part, h = '', exact, half, quarter, min } = groupsOf(match)
  // « 一点 » veut aussi dire « un peu »
  if (h === '一' && !part && !exact && !half && !quarter && !min) return undefined

  let minutes = 0
  if (half) minutes = 30
  else if (quarter) minutes = chineseNumber(quarter) * 15
  else if (min) minutes = chineseNumber(min.replace('分', ''))

  const hours = part ? hoursInPart(chineseNumber(h), ZH_PARTS[part]) : chineseNumber(h)
  return hours === null ? null : clock(hours, minutes)
}

/** Règles du chinois. */
function chineseGrammar(): Grammar {
  const parts = Object.keys(ZH_PARTS).join('|')
  const date = (body: string) => pattern(`${ZH_BEFORE}[从在]?${body}${ZH_AFTER}(?:开始|起)?`)

  return {
    recurrences: [
      { pattern: pattern('每个?工作日'), read: () => repeatOn(WORKING_DAYS) },
      {
        pattern: pattern(`每个?${ZH_WEEK}(?<days>[${ZH_WEEKDAYS}]+(?:[、,和及]${ZH_WEEK}?[${ZH_WEEKDAYS}]+)*)(?!次)`),
        read: (match) => {
          const days = [...(groupsOf(match).days ?? '')].filter((char) => ZH_WEEKDAYS.includes(char))
          return repeatOn(days.map(chineseWeekday))
        },
      },
      {
        // « 每月15号 » n'est pas pris en charge, il reste entier dans le titre
        pattern: pattern(
          String.raw`每(?<n>${ZH_NUMBER})?(?:(?<daily>天)|(?<weekly>个?${ZH_WEEK})|(?<monthly>个?月(?!\d|[一二三四五六七八九十]+[日号]))|(?<yearly>年))(?:一次)?`,
        ),
        read: (match) => {
          const groups = groupsOf(match)
          return repeatEvery(frequencyOf(groups), groups.n ? chineseNumber(groups.n) : 1)
        },
      },
    ],
    dates: [
      { pattern: date(ISO_DATE), read: readIsoDate },
      { pattern: date(NUMERIC_DATE), read: readNumericDate(true) },
      {
        pattern: date(String.raw`(?:(?<y>\d{4})年)?(?<m>\d{1,2})月(?<d>\d{1,2})[日号]?`),
        read: (match, now) => {
          const { y, m, d } = groupsOf(match)
          return writtenDay(now, Number(d), Number(m), y)
        },
      },
      ...['今天', '明天', '(?<!大)后天', '大后天'].map((day, offset) => ({
        pattern: date(day),
        read: (_match: RegExpMatchArray, now: Date) => addDays(now, offset),
      })),
      {
        pattern: date(
          `(?<n>${ZH_NUMBER})(?:(?<daily>天)|(?<weekly>个?${ZH_WEEK})|(?<monthly>个月)|(?<yearly>年))(?:之后|以后|后)`,
        ),
        read: (match, now) => {
          const groups = groupsOf(match)
          return delayedDay(now, chineseNumber(groups.n ?? ''), frequencyOf(groups))
        },
      },
      {
        // « 上周一 » est passé, « 一周一次 » est un rythme
        pattern: date(
          String.raw`(?<![一二两三四五六七八九十每个上下\d])(?:(?<next>下)|[这本])?个?${ZH_WEEK}(?<weekday>[${ZH_WEEKDAYS}])(?!次)`,
        ),
        read: (match, now) => {
          const { next, weekday = '' } = groupsOf(match)
          const target = chineseWeekday(weekday)
          // « 下周五 » est le vendredi de la semaine suivante, pas le prochain vendredi
          return next ? addDays(now, 7 - isoWeekday(now) + target) : nextWeekday(now, target)
        },
      },
    ],
    times: [
      {
        pattern: pattern(
          String.raw`(?<!第)${ZH_BEFORE}(?:(?<part>${parts})\s*)?(?<h>${ZH_NUMBER})(?:点(?<exact>钟|整)?|时(?!间|候))` +
            String.raw`(?:(?<half>半)|(?<quarter>[一三])刻|(?<min>${ZH_NUMBER}分|\d{2}(?!\d)|[二三四五]?十[${ZH_DIGITS}]?))?` +
            '(?!建议|意见|要求|原因|内容|想法|理由|问题)',
        ),
        read: readChineseTime,
      },
      {
        pattern: pattern(String.raw`${ZH_BEFORE}(?:(?<part>${parts})\s*)?${CLOCK}${ZH_AFTER}`),
        read: (match) => {
          const groups = groupsOf(match)
          return readClock(groups, groups.part ? ZH_PARTS[groups.part] : undefined)
        },
      },
      {
        afterDate: true,
        pattern: pattern(`(?<part>${parts})`),
        read: (match) => partClock(ZH_PARTS[groupsOf(match).part ?? '']),
      },
    ],
    tiedBefore: /(?:到|至|自从|截止|截至)\s*$/u,
    // « 周一到周五 » est un intervalle, « 明天到北京 » une arrivée
    tiedAfter: /^\s*(?:的|性|之?前|以前|[到至](?:周|星期|礼拜|明天|后天|\d))/u,
  }
}

const BUILDERS: Record<Locale, () => Grammar> = {
  fr: () => latinGrammar(FRENCH),
  en: () => latinGrammar(ENGLISH),
  es: () => latinGrammar(SPANISH),
  pt: () => latinGrammar(PORTUGUESE),
  zh: chineseGrammar,
}

// Construites à leur première utilisation : l'app n'en utilise qu'une
const grammars = new Map<Locale, Grammar>()

/**
 * Règles d'une langue.
 * @param locale Langue de l'interface
 */
export function grammarOf(locale: Locale): Grammar {
  const known = grammars.get(locale)
  if (known) return known

  const grammar = BUILDERS[locale]()
  grammars.set(locale, grammar)
  return grammar
}
