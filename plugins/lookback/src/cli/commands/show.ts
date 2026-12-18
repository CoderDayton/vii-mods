import { parseArgs } from 'node:util'

import { formatMatches, formatSession } from '../../core/search/session'
import { DEFAULT_TUNING } from '../../core/search/tuning'
import { coverage } from '../../core/text/terms'
import type { Config } from '../../runtime/config'
import { MIN_COVERAGE, weighTerms } from '../../runtime/search'
import type { Store } from '../../runtime/store/store'
import { integer, kindsOf, textOf } from '../args'
import { EXIT } from '../io'
import type { ExitCode, Io } from '../io'
import { openForReading } from '../open'
import { oneSession } from '../sessions'

const MAX_LIMIT = 500
const MAX_OFFSET = 1_000_000
const OUTPUT_CHARS = 8000
const ENTRY_CHARS = 400

const OPTIONS = {
  limit: { type: 'string' },
  offset: { type: 'string' },
  kind: { type: 'string', multiple: true },
  query: { type: 'string' },
  json: { type: 'boolean' },
} as const

// The entries of a session past `offset` that hold enough of the question, best first: rare words weigh more,
// and what was said outweighs tool output. Every entry that holds a word of it when none holds enough.
const matchesOf = (store: Store, session: string, query: string, offset: number, kinds: Parameters<Store['sessionMatches']>[2]) => {
  const { kept, weights } = weighTerms(store, query)
  const scored = store
    .sessionMatches(session, kept, kinds)
    .filter(m => m.place > offset)
    .map(m => ({ m, share: coverage(m.text, kept, weights) }))
  const enough = scored.filter(s => s.share >= MIN_COVERAGE)
  const ranked = (enough.length > 0 ? enough : scored).sort((a, b) => b.share * DEFAULT_TUNING.kindWeight[b.m.kind] - a.share * DEFAULT_TUNING.kindWeight[a.m.kind] || a.m.place - b.m.place)
  return { terms: kept, matches: ranked.map(s => s.m) }
}

export const show = async (argv: string[], io: Io, config: Config): Promise<ExitCode> => {
  const { values, positionals } = parseArgs({ args: argv, options: OPTIONS, allowPositionals: true, strict: true })
  const prefix = textOf(positionals, 'show needs a session id, or the start of one')
  const limit = integer('limit', values.limit, 1, MAX_LIMIT, 60)
  const offset = integer('offset', values.offset, 0, MAX_OFFSET, 0)
  const kinds = kindsOf(values.kind)

  const opened = openForReading(config, io)
  if ('code' in opened) return opened.code
  const { store } = opened
  try {
    const session = oneSession(store, prefix, io)
    if (session === null) return EXIT.failed
    const query = values.query?.trim() ?? ''
    if (query !== '') {
      const { terms, matches } = matchesOf(store, session.session, query, offset, kinds)
      io.stdout(
        values.json === true
          ? `${JSON.stringify({ session, offset, terms, matches }, null, 2)}\n`
          : `${formatMatches(session, matches, terms, { maxChars: OUTPUT_CHARS, entryChars: ENTRY_CHARS })}\n`,
      )
      return EXIT.ok
    }
    const entries = store.sessionEntries(session.session, { limit, offset, kinds })
    const summary = kinds === undefined ? session : { ...session, entries: store.sessionCount(session.session, kinds) }
    io.stdout(
      values.json === true
        ? `${JSON.stringify({ session, offset, entries }, null, 2)}\n`
        : `${formatSession(summary, entries, { offset, maxChars: OUTPUT_CHARS, entryChars: ENTRY_CHARS })}\n`,
    )
    return EXIT.ok
  } finally {
    store.close()
  }
}
