import { parseArgs } from 'node:util'

import { formatMatches, formatSession } from '../../core/search/session'
import type { Config } from '../../runtime/config'
import { matchesOf } from '../../runtime/matches'
import { integer, kindsOf, textOf } from '../args'
import { EXIT } from '../io'
import type { ExitCode, Io } from '../io'
import { embedderFor, openForReading, QUERY_EMBED_TIMEOUT_MS } from '../open'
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
      const { terms, matches, weaker } = await matchesOf(store, embedderFor(config, { timeoutMs: QUERY_EMBED_TIMEOUT_MS }), session.session, query, { offset, kinds })
      io.stdout(
        values.json === true
          ? `${JSON.stringify({ session, offset, terms, weaker, matches }, null, 2)}\n`
          : `${formatMatches(session, matches, terms, { maxChars: OUTPUT_CHARS, entryChars: ENTRY_CHARS, weaker })}\n`,
      )
      return EXIT.ok
    }
    const entries = store.sessionEntries(session.session, { limit, offset, kinds })
    const last = kinds === undefined ? undefined : store.lastPlace(session.session, kinds)
    io.stdout(
      values.json === true
        ? `${JSON.stringify({ session, offset, entries }, null, 2)}\n`
        : `${formatSession(session, entries, { offset, last, maxChars: OUTPUT_CHARS, entryChars: ENTRY_CHARS })}\n`,
    )
    return EXIT.ok
  } finally {
    store.close()
  }
}
