import { stemAt, stemOf } from '../text/terms'
import type { HitEntry, SessionHit } from './group'

export type FormatOptions = {
  maxChars: number
  // How many sessions come before these, and how many matched beyond them.
  offset?: number
  more?: number
}

const ENTRY_WIDTH = 260
const CONTEXT_WIDTH = 160
const ASKED_WIDTH = 120
const REPLY_WIDTH = 80
// An `asked` line that holds no word of the question only says which turn this is. A session with a title has
// that said in its heading, and goes without.
const BARE_ASKED_WIDTH = 80
const MAX_OCCURRENCES = 400
const LABEL_WIDTH = 9
const ELLIPSIS = '…'
// Room kept for the last line, which counts what was left out.
const FOOT_CHARS = 60

// The first stretch of `span` characters holding the most different terms, or null when none is held.
export const densest = (lower: string, terms: readonly string[], span: number): { from: number; to: number } | null => {
  const hits: { at: number; end: number; term: number }[] = []
  terms.forEach((t, term) => {
    const word = stemOf(t)
    if (word === '') return
    for (let at = stemAt(lower, word); at >= 0 && hits.length < MAX_OCCURRENCES; at = stemAt(lower, word, at + word.length)) hits.push({ at, end: at + word.length, term })
  })
  if (hits.length === 0) return null
  hits.sort((a, b) => a.at - b.at)
  const inside = new Map<number, number>()
  let best = { count: 0, from: 0, to: 0 }
  let right = 0
  for (let left = 0; left < hits.length; left++) {
    const from = hits[left]!.at
    while (right < hits.length && hits[right]!.end - from <= span) {
      const { term } = hits[right]!
      inside.set(term, (inside.get(term) ?? 0) + 1)
      right++
    }
    if (inside.size > best.count) best = { count: inside.size, from, to: Math.max(hits[left]!.end, hits[right - 1]?.end ?? 0) }
    const { term } = hits[left]!
    const n = (inside.get(term) ?? 1) - 1
    if (n <= 0) inside.delete(term)
    else inside.set(term, n)
  }
  return { from: best.from, to: best.to }
}

// A one-line window of the text centred on where its terms gather, else its start.
export const snippetOf = (text: string, terms: readonly string[], width: number): string => {
  const flat = text.replace(/\s+/g, ' ').trim()
  if (flat.length <= width) return flat
  const found = densest(flat.toLowerCase(), terms, Math.floor(width * 0.8))
  let start = found === null ? 0 : Math.max(0, Math.min(flat.length - width, found.from - Math.floor((width - (found.to - found.from)) / 2)))
  // Start at a word, unless that would cut off the first term.
  if (start > 0 && flat[start - 1] !== ' ') {
    const space = flat.indexOf(' ', start)
    if (space >= 0 && (found === null || space < found.from)) start = space + 1
  }
  const end = Math.min(flat.length, start + width)
  return `${start > 0 ? ELLIPSIS : ''}${flat.slice(start, end).trim()}${end < flat.length ? ELLIPSIS : ''}`
}

const holdsAny = (text: string, terms: readonly string[]): boolean => {
  const lower = text.toLowerCase()
  return terms.some(t => t !== '' && stemAt(lower, stemOf(t)) >= 0)
}

export const folderOf = (project: string): string => project.split('/').filter(Boolean).pop() ?? '-'

export const textInLine = (kind: string, text: string): string => {
  const cut = text.indexOf('\n')
  if (kind !== 'image' || cut < 0) return text
  return `${text.slice(cut + 1)} (${text.slice(0, cut).split('/').pop()})`
}

// The day in local time, as a question about "yesterday" is read.
export const dateOf = (ts: number): string => {
  const d = new Date(ts)
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-')
}

export const SHORT_ID = 8

export const OWN_MARK = 'this session, earlier'
export const BEST_MARK = 'best match'

export const headOf = (hit: { ts: number; project: string; session: string; parent?: string; title?: string; own?: true; best?: true }): string =>
  [
    dateOf(hit.ts),
    folderOf(hit.project),
    hit.session.slice(0, SHORT_ID),
    ...(hit.parent === undefined ? [] : [`sub-agent of ${hit.parent.slice(0, SHORT_ID)}`]),
    ...(hit.own === true ? [OWN_MARK] : []),
    ...(hit.best === true ? [BEST_MARK] : []),
    ...(hit.title === undefined ? [] : [hit.title]),
  ].join('  ')

// The leading blocks that fit in `maxChars` with room for a last line; at least one is kept.
export const fitBlocks = (blocks: readonly string[], maxChars: number): string[] => {
  const kept: string[] = []
  let used = 0
  for (const block of blocks) {
    const next = used + block.length + 2
    if (next > maxChars - FOOT_CHARS && kept.length > 0) break
    kept.push(block)
    used = next
  }
  return kept
}

const line = (label: string, text: string): string => `  ${label.padEnd(LABEL_WIDTH)} ${text}`

const sameText = (text: string): string => text.replace(/\s+/g, ' ').trim().toLowerCase()

const shortPath = (path: string): string => path.split('/').filter(Boolean).slice(-2).join('/')

// One session, read as it happened: the files it changed, then each turn that holds a match, oldest first. A
// turn is the prompt that opened it, its matches with their place in the session, then the last thing Claude
// said in it and what the user typed next, which tells whether the answer held. A text is shown once.
const render = (hit: SessionHit, terms: readonly string[]): string => {
  const shown = new Set(hit.entries.map(e => sameText(e.text)))
  const around = (label: string, text: string | undefined, width: number, bare: number | null): string[] => {
    if (text === undefined || shown.has(sameText(text))) return []
    // A list with no question, such as one by time, keeps every line.
    const holds = terms.length === 0 || holdsAny(text, terms)
    if (!holds && bare === null) return []
    shown.add(sameText(text))
    return [line(label, snippetOf(text, terms, holds ? width : bare ?? width))]
  }
  const place = (e: HitEntry): string => (e.place === undefined ? '' : `#${e.place} `)
  const turns = new Map<number, HitEntry[]>()
  for (const entry of [...hit.entries].sort((a, b) => a.id - b.id)) turns.set(entry.turn ?? entry.id, [...(turns.get(entry.turn ?? entry.id) ?? []), entry])

  // An image entry holds the image's path on its first line and its caption after it.
  const shownEntry = (e: HitEntry): string[] => {
    if (e.kind !== 'image') return [line(e.kind, place(e) + snippetOf(e.text, terms, ENTRY_WIDTH))]
    const cut = e.text.indexOf('\n')
    return [line('image', place(e) + snippetOf(e.text.slice(cut + 1), terms, ENTRY_WIDTH)), line('', e.text.slice(0, cut))]
  }
  const files = hit.files === undefined || hit.files.length === 0 ? [] : [line('changed', hit.files.map(shortPath).join(', '))]
  const lines = [...turns.entries()]
    .sort(([a], [b]) => a - b)
    .flatMap(([, entries]) => {
      const first = entries[0]
      return [
        ...around('asked', first?.asked, ASKED_WIDTH, hit.title === undefined ? BARE_ASKED_WIDTH : null),
        ...entries.flatMap(shownEntry),
        ...around('ended', first?.ended, CONTEXT_WIDTH, null),
        ...around('reply', first?.reply, REPLY_WIDTH, null),
      ]
    })
  return [headOf(hit), ...files, ...lines].join('\n')
}

// The hits as plain text for the model or the terminal, cut to `maxChars`: whole sessions are kept, and a last
// line counts the rest and names the offset that continues after the last one shown.
export const formatHits = (hits: readonly SessionHit[], terms: readonly string[], options: FormatOptions): string => {
  const offset = options.offset ?? 0
  if (hits.length === 0) return offset > 0 ? 'No more sessions match.' : 'No past session matches.'
  const kept = fitBlocks(
    hits.map(h => render(h, terms)),
    options.maxChars,
  )
  const left = hits.length - kept.length + (options.more ?? 0)
  const body = kept.join('\n\n')
  return left === 0 ? body : `${body}\n\n${ELLIPSIS} ${left} more ${left === 1 ? 'session' : 'sessions'}; go on with offset ${offset + kept.length}`
}
