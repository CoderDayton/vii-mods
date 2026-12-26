import { isEcho } from '../core/search/echo'
import { sameStart } from '../core/search/group'
import { DEFAULT_TUNING } from '../core/search/tuning'
import type { Tuning } from '../core/search/tuning'
import { coverage } from '../core/text/terms'
import type { EntryKind, StoredEntry } from '../core/types'
import { EmbeddingUnavailableError } from './embedding/embedder'
import type { Embedder } from './embedding/embedder'
import { MIN_COVERAGE, weighTerms } from './search'
import type { Store } from './store/store'

export type MatchOptions = {
  // Only entries past this place in the session.
  offset?: number
  kinds?: readonly EntryKind[]
  until?: number
  tuning?: Tuning
}

export type SessionMatches = {
  terms: string[]
  matches: (StoredEntry & { place: number })[]
  // Matches left out for scoring far below the best one, or for coming after the most that are shown.
  weaker: number
  semantic: 'used' | 'off' | 'unavailable'
}

// The entries of a session that answer a question, best first: by the share of its words they hold, by BM25 and
// by meaning. A text said more than once is kept once.
export const matchesOf = async (store: Store, embedder: Embedder | null, session: string, query: string, options: MatchOptions = {}): Promise<SessionMatches> => {
  const { kindWeight, inSession } = options.tuning ?? DEFAULT_TUNING
  const { kept, weights } = weighTerms(store, query)

  let semantic: SessionMatches['semantic'] = 'off'
  let meaning = new Map<number, number>()
  if (embedder !== null && store.vectors?.model === embedder.model) {
    try {
      const [vector] = await embedder.embed([query], 'query')
      if (vector !== undefined) meaning = new Map(store.semantic(vector, Infinity, { session, kinds: options.kinds, until: options.until }, 1 - inSession.meaningFloor).map(r => [r.id, r.score]))
      semantic = 'used'
    } catch (error) {
      if (!(error instanceof EmbeddingUnavailableError)) throw error
      semantic = 'unavailable'
    }
  }

  const nearest = [...meaning.keys()].slice(0, inSession.nearest)
  const isNearest = new Set(nearest)
  const found = store
    .sessionMatches(session, kept, options.kinds, nearest)
    .filter(m => m.place > (options.offset ?? 0) && (options.until === undefined || m.ts < options.until) && !isEcho(m))
    .map(({ words, ...m }) => ({ m, words, share: coverage(m.text, kept, weights), near: Math.max(0, (meaning.get(m.id) ?? 0) - inSession.meaningFloor) }))
  const enough = found.filter(f => f.share >= MIN_COVERAGE || isNearest.has(f.m.id))
  const topWords = found.reduce((most, f) => Math.max(most, f.words), 0) || 1
  const topNear = found.reduce((most, f) => Math.max(most, f.near), 0) || 1
  const seen = new Set<string>()
  const ranked = (enough.length > 0 ? enough : found)
    .map(({ m, words, share, near }) => ({
      m,
      score: ((1 - inSession.words - inSession.meaning) * share + (inSession.words * words) / topWords + (inSession.meaning * near) / topNear) * Math.sqrt(kindWeight[m.kind]),
    }))
    .sort((a, b) => b.score - a.score || a.m.place - b.m.place)
    .filter(({ m }) => !seen.has(sameStart(m.text)) && seen.add(sameStart(m.text)))
  const least = (ranked[0]?.score ?? 0) * inSession.minShare
  const strong = ranked.filter(r => r.score >= least).slice(0, inSession.most)
  return { terms: kept, matches: strong.map(r => r.m), weaker: ranked.length - strong.length, semantic }
}
