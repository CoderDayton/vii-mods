import type { RecentSession, SessionSummary, StoredEntry } from '../types'
import { dateOf, folderOf, headOf as hitHeadOf, snippetOf, textInLine } from './format'

export type SessionFormatOptions = {
  // How many entries of the session come before the ones given.
  offset: number
  // The place of the last entry there is to read, when it is not the session's last.
  last?: number
  maxChars: number
  entryChars: number
}

const ELLIPSIS = '…'

const timeOf = (ts: number): string => {
  const d = new Date(ts)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

const count = (n: number): string => `${n} ${n === 1 ? 'entry' : 'entries'}`

const headOf = (s: SessionSummary): string => {
  const days = dateOf(s.first) === dateOf(s.last) ? dateOf(s.first) : `${dateOf(s.first)} to ${dateOf(s.last)}`
  const owner = s.parent === undefined ? '' : `  sub-agent of ${s.parent}`
  return `${s.session}${owner}  ${folderOf(s.project)}  ${days}  ${count(s.entries)}`
}

const lineOf = (e: StoredEntry, width: number): string => {
  const flat = textInLine(e.kind, e.text).replace(/\s+/g, ' ').trim()
  return `${timeOf(e.ts)} ${e.kind.padEnd(9)} ${flat.length <= width ? flat : `${flat.slice(0, width).trimEnd()}${ELLIPSIS}`}`
}

// A session as a transcript: one line for each entry, oldest first, times in UTC. When entries are left out,
// by the caller or to fit `maxChars`, the last line names the offset that continues from the last one shown.
export const formatSession = (summary: SessionSummary, entries: readonly (StoredEntry & { place?: number })[], options: SessionFormatOptions): string => {
  const head = headOf(summary)
  const reserve = 80
  const kept: string[] = []
  let used = head.length
  for (const entry of entries) {
    const line = lineOf(entry, options.entryChars)
    if (used + line.length + 1 > options.maxChars - reserve && kept.length > 0) break
    kept.push(line)
    used += line.length + 1
  }
  const last = options.last ?? summary.entries
  if (kept.length === 0 && options.offset > 0) return [head, `${ELLIPSIS} no entries past ${last}`].join('\n')
  const end = entries[kept.length - 1]?.place ?? options.offset + kept.length
  const whole = options.offset === 0 && end >= last
  const foot = whole ? [] : [`${ELLIPSIS} entries ${options.offset + 1} to ${end} of ${summary.entries}${end < last ? `; go on with offset ${end}` : ''}`]
  return [head, ...kept, ...foot].join('\n')
}

// How many of the best matches are shown at full width, and the width of the ones after them.
const WIDE_MATCHES = 5
const NARROW_CHARS = 200

// The entries of a session that match a question, given best first: the best that fit are shown in the order of
// the session, each with its place and cut around where the question's words gather.
export const formatMatches = (summary: SessionSummary, matches: readonly (StoredEntry & { place: number })[], terms: readonly string[], options: Omit<SessionFormatOptions, 'offset' | 'last'> & { weaker?: number }): string => {
  const head = headOf(summary)
  if (matches.length === 0) return `${head}\nNo entry here holds those words. Read the session without a query, or search again.`
  const reserve = 140
  const kept: { place: number; line: string }[] = []
  let used = head.length
  for (const [i, m] of matches.entries()) {
    const width = i < WIDE_MATCHES ? options.entryChars : Math.min(NARROW_CHARS, options.entryChars)
    const line = `#${m.place} ${timeOf(m.ts)} ${m.kind.padEnd(9)} ${snippetOf(textInLine(m.kind, m.text), terms, width)}`
    if (used + line.length + 1 > options.maxChars - reserve && kept.length > 0) break
    kept.push({ place: m.place, line })
    used += line.length + 1
  }
  const left = matches.length - kept.length + (options.weaker ?? 0)
  const foot = left === 0 ? [] : [`${ELLIPSIS} ${left} weaker ${left === 1 ? 'match' : 'matches'} left out; \`kind\` narrows them, \`offset\` without a query reads around a place`]
  return [head, ...kept.sort((a, b) => a.place - b.place).map(k => k.line), ...foot].join('\n')
}

export const formatSessionList = (sessions: readonly SessionSummary[]): string => sessions.map(headOf).join('\n')

const TOPIC_CHARS = 90
const ENDED_CHARS = 140

const flat = (text: string | null, max: number): string => {
  const one = (text ?? '').replace(/\s+/g, ' ').trim()
  return one.length <= max ? one : `${one.slice(0, max).trimEnd()}${ELLIPSIS}`
}

// A line for each session: its day, folder and short id, then its title, or else the start of its first prompt.
// A second line says how it ended.
export const formatRecent = (sessions: readonly RecentSession[]): string =>
  sessions
    .map(s => {
      const topic = flat(s.title ?? s.asked, TOPIC_CHARS)
      const ended = flat(s.ended, ENDED_CHARS)
      const head = hitHeadOf({ ts: s.last, project: s.project, session: s.session, ...(topic === '' ? {} : { title: topic }) })
      return ended === '' ? head : `${head}\n  ${'ended'.padEnd(9)} ${ended}`
    })
    .join('\n')
