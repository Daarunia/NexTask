import { DEFAULT_START_HOUR, dayStartDate } from '@core/shared/day.helper'
import type { RecurrenceInput } from '@core/shared/recurrence.constants'
import { isoWeekday, startOfLocalDay } from '@core/shared/recurrence.helper'
import type { Locale } from '@core/shared/settings.constants'
import { TAG_NAME_MAX_LENGTH } from '@core/shared/validation.constants'
import { type ClockTime, type Grammar, type GrammarRule, type RepeatRule, grammarOf } from './quickAddGrammar.helper'

/**
 * Lecture d'une saisie de l'ajout rapide : « Appeler le garage demain 14h
 * #perso » donne le titre « Appeler le garage », la date et le tag.
 *
 * Fonctions pures, sans Vue ni store : la langue, l'heure courante et les tags
 * existants sont passés en paramètres. Une saisie donne au plus une date, une
 * heure et une répétition, les premières reconnues, et tous ses tags.
 */

/** Nature d'un élément reconnu. */
export type QuickAddKind = 'date' | 'time' | 'recurrence' | 'tag'

/** Élément reconnu dans la saisie, retiré du titre. */
export interface QuickAddFragment {
  kind: QuickAddKind
  key: string // identité pour l'écarter, la même où que le texte soit dans la saisie
  source: string // texte tel que saisi
  start: number // place dans la saisie (normalisée en NFC), fin exclue
  end: number
  tag?: string // nom du tag, celui du tag existant s'il y en a un
}

/** Contexte de lecture d'une saisie. */
export interface QuickAddContext {
  locale: Locale
  now: Date
  tagNames: readonly string[] // tags existants
  dismissed: ReadonlySet<string> // clés des éléments écartés, laissés dans le titre
}

/** Tâche décrite par une saisie. */
export interface QuickAddEntry {
  title: string
  startDate: Date | null
  tags: string[]
  recurrence: RecurrenceInput | null
  fragments: QuickAddFragment[] // dans l'ordre de la saisie
}

/** Portion de la saisie, fin exclue. */
interface Range {
  start: number
  end: number
}

/** Lecture en cours. */
interface Scan {
  source: string
  folded: string // même longueur que `source`
  context: QuickAddContext
  grammar: Grammar
  fragments: QuickAddFragment[]
  claimed: Range[] // portions déjà lues, éléments écartés et dates impossibles comprises
  tiedEnds: number[] // fins des dates rattachées à un nom (« la réunion de lundi »)
}

// Début d'un tag : `#` hors d'un mot (le chinois n'a pas d'espaces), et texte d'un nouveau tag
const TAG_START = /(?<![\p{N}_#/&]|[^\P{L}\p{Script=Han}])#/gu
const NEW_TAG = /^[^\s#,;:!?()[\]{}"，。、；：！？（）]+/u

// Entre deux éléments qui se suivent (« demain, 14h »)
const GAP = /^[\s,]*$/

/**
 * Retire les caractères donnés en fin de texte. Parcours linéaire, là où une
 * expression `[…]+$` revient en arrière sur chaque suite qui ne finit pas le texte.
 * @param text Texte à nettoyer
 * @param chars Caractères à retirer
 */
function trimEndChars(text: string, chars: string): string {
  let end = text.length
  while (end > 0 && chars.includes(text[end - 1])) end--
  return text.slice(0, end)
}

/**
 * Texte comparable, un caractère pour un : minuscules, sans accents, chiffres
 * et ponctuation chinois en demi-chasse. Un caractère qui changerait de
 * longueur est gardé tel quel, les places restent celles de la saisie.
 */
function fold(text: string): string {
  let folded = ''
  for (const char of text) {
    const plain = char.normalize('NFKD').replaceAll(/\p{M}/gu, '').toLowerCase()
    folded += plain.length === char.length ? plain : char
  }
  return folded.replaceAll('’', "'")
}

/** Vrai si deux portions se chevauchent. */
function overlaps(a: Range, b: Range): boolean {
  return a.start < b.end && b.start < a.end
}

/** Vrai si `start` suit directement une de ces fins, à des espaces ou une virgule près. */
function follows(scan: Scan, start: number, ends: number[]): boolean {
  return ends.some((previous) => previous <= start && GAP.test(scan.folded.slice(previous, start)))
}

/** Vrai si une portion complète un nom plutôt que de dater la tâche (« la réunion de lundi à 14h »). */
function isTied(scan: Scan, kind: QuickAddKind, range: Range): boolean {
  return (
    scan.grammar.tiedBefore.test(scan.folded.slice(0, range.start)) ||
    scan.grammar.tiedAfter.test(scan.folded.slice(range.end)) ||
    (kind === 'time' && follows(scan, range.start, scan.tiedEnds))
  )
}

/**
 * Note un élément reconnu.
 * @returns Faux s'il a été écarté, il reste alors dans le titre
 */
function accept(scan: Scan, kind: QuickAddKind, range: Range, tag?: string): boolean {
  scan.claimed.push(range)
  const key = `${kind}:${tag === undefined ? scan.folded.slice(range.start, range.end) : fold(tag)}`
  if (scan.context.dismissed.has(key)) return false

  const fragment = { kind, key, source: scan.source.slice(range.start, range.end), ...range }
  scan.fragments.push(tag === undefined ? fragment : { ...fragment, tag })
  return true
}

/**
 * Tag qui commence à une place de la saisie, juste après son `#` : le plus long
 * tag existant, espaces compris, sinon un mot, qui sera un nouveau tag.
 */
function readTag(scan: Scan, start: number): { name: string; end: number } | null {
  const rest = scan.folded.slice(start)
  const typed = scan.source.slice(start)

  let best: string | null = null
  for (const name of scan.context.tagNames) {
    const key = fold(name.normalize('NFC'))
    const isWhole = !/^[\p{L}\p{N}_-]/u.test(rest.slice(key.length))
    if (!key || /^\d+$/.test(key) || !rest.startsWith(key) || !isWhole) continue
    // À longueur égale (« cote » et « côté »), celui écrit avec les mêmes accents
    const isExact = typed.toLowerCase().startsWith(name.toLowerCase())
    if (best === null || name.length > best.length || (name.length === best.length && isExact)) best = name
  }
  if (best !== null) return { name: best, end: start + best.normalize('NFC').length }

  const word = trimEndChars(NEW_TAG.exec(typed)?.[0] ?? '', "'’.")
  // Ni un numéro (« #123 »), ni des signes seuls
  if (!/[\p{L}\p{Extended_Pictographic}]/u.test(word) || word.length > TAG_NAME_MAX_LENGTH) return null
  return { name: word, end: start + word.length }
}

/** Relève les tags de la saisie. */
function scanTags(scan: Scan) {
  for (const match of scan.folded.matchAll(TAG_START)) {
    const start = match.index ?? 0
    // Dans le nom d'un tag déjà lu
    if (scan.claimed.some((range) => overlaps(range, { start, end: start + 1 }))) continue
    const tag = readTag(scan, start + 1)
    if (tag) accept(scan, 'tag', { start, end: tag.end }, tag.name)
  }
}

/**
 * Relève le premier élément d'une nature, le plus long à la même place.
 * @param scan Lecture en cours
 * @param kind Nature cherchée
 * @param rules Règles de la langue
 * @returns Sa valeur, `null` si la saisie n'en a pas
 */
function scanFirst<T>(scan: Scan, kind: QuickAddKind, rules: GrammarRule<T>[]): T | null {
  const candidates = rules.flatMap((rule) =>
    [...scan.folded.matchAll(rule.pattern)].map((match) => {
      const start = match.index ?? 0
      return {
        range: { start, end: start + match[0].length },
        value: rule.read(match, scan.context.now),
        afterDate: rule.afterDate ?? false,
      }
    }),
  )
  candidates.sort((a, b) => a.range.start - b.range.start || b.range.end - a.range.end)

  // Fins de la date et de la répétition, seules à pouvoir être suivies d'un moment de la journée
  const anchors = scan.fragments.filter((fragment) => fragment.kind !== 'tag').map(({ end }) => end)
  const tied: Range[] = []
  let found: T | null = null

  for (const { range, value, afterDate } of candidates) {
    if (value === undefined || [...scan.claimed, ...tied].some((other) => overlaps(other, range))) continue
    if (afterDate && !follows(scan, range.start, anchors)) continue

    if (isTied(scan, kind, range)) {
      tied.push(range)
      scan.tiedEnds.push(range.end)
    } else if (value === null) {
      // Date impossible, laissée entière dans le titre
      scan.claimed.push(range)
    } else if (found === null && accept(scan, kind, range)) {
      found = value
    }
  }
  return found
}

/**
 * Éléments sans leurs répétitions, un même tag pouvant être saisi deux fois.
 * @param fragments Éléments, dans l'ordre de la saisie
 */
export function uniqueFragments(fragments: QuickAddFragment[]): QuickAddFragment[] {
  return fragments.filter(({ key }, index) => fragments.findIndex((other) => other.key === key) === index)
}

/** Date d'un jour à une heure. */
function at(day: Date, offset: number, { hours, minutes }: ClockTime): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + offset, hours, minutes)
}

/**
 * Date de début de la tâche. Un jour sans heure prend l'heure par défaut de
 * l'app (cf. dayStartDate), une heure ou une répétition sans jour commence
 * aujourd'hui, ou demain si l'heure est passée. Une répétition à jours fixes
 * commence le premier de ces jours, à partir de la date donnée s'il y en a une.
 */
function startDateOf(day: Date | null, time: ClockTime | null, repeat: RepeatRule | null, now: Date): Date | null {
  if (!day && !time && !repeat) return null

  const today = startOfLocalDay(now)
  const clock = time ?? { hours: DEFAULT_START_HOUR, minutes: 0 }

  if (repeat?.weekdays) {
    const offsets = [0, 1, 2, 3, 4, 5, 6, 7]
    const dates = offsets.map((offset) => at(day ?? today, offset, clock))
    return dates.find((date) => date > now && repeat.weekdays?.includes(isoWeekday(date))) ?? null
  }

  if (day) return time ? at(day, 0, time) : dayStartDate(day, now)

  const start = at(today, 0, clock)
  return start > now ? start : at(today, 1, clock)
}

/** Règle envoyée à l'API, comme celle d'un préréglage du champ « Répéter ». */
function recurrenceInput(repeat: RepeatRule, startDate: Date): RecurrenceInput {
  const { frequency, interval, weekdays } = repeat
  return {
    anchor: 'schedule',
    frequency,
    interval,
    ...(frequency === 'weekly' && { weekdays: weekdays ?? [isoWeekday(startDate)] }),
    ...(frequency === 'monthly' && { monthlyMode: 'dayOfMonth' as const }),
    endType: 'never',
    skipIfPending: true,
    leadDays: 0,
  }
}

/** Titre sans les éléments reconnus, ni les espaces et la ponctuation qu'ils laissent. */
function titleWithout(source: string, fragments: QuickAddFragment[]): string {
  if (!fragments.length) return source.trim()

  let title = ''
  let position = 0
  for (const { start, end } of fragments) {
    title += source.slice(position, start)
    position = end
  }
  title += source.slice(position)

  const cleaned = title
    .replaceAll(/\(\s*\)|\[\s*\]/g, '')
    .replaceAll(/\s+/g, ' ')
    .replaceAll(/ (?=[,.](?: |$))/g, '')
    .replace(/^[ ,;:，、；：]+/, '')
    .replace(/^[-–—] /, '')
  return trimEndChars(cleaned, ' ,;:，、；：')
    .replace(/ [-–—]$/, '')
    .trim()
}

/**
 * Lit une saisie de l'ajout rapide.
 * @param text Texte saisi
 * @param context Langue, heure courante, tags existants et éléments écartés
 * @returns La tâche décrite, son titre étant vide si la saisie n'en contient pas
 */
export function parseQuickAdd(text: string, context: QuickAddContext): QuickAddEntry {
  const source = text.normalize('NFC')
  const scan: Scan = {
    source,
    folded: fold(source),
    context,
    grammar: grammarOf(context.locale),
    fragments: [],
    claimed: [],
    tiedEnds: [],
  }

  scanTags(scan)
  const repeat = scanFirst(scan, 'recurrence', scan.grammar.recurrences)
  const day = scanFirst(scan, 'date', scan.grammar.dates)
  const time = scanFirst(scan, 'time', scan.grammar.times)

  const fragments = [...scan.fragments].sort((a, b) => a.start - b.start)
  const startDate = startDateOf(day, time, repeat, context.now)

  return {
    title: titleWithout(source, fragments),
    startDate,
    tags: uniqueFragments(fragments).flatMap(({ tag }) => (tag === undefined ? [] : [tag])),
    recurrence: repeat && startDate ? recurrenceInput(repeat, startDate) : null,
    fragments,
  }
}
