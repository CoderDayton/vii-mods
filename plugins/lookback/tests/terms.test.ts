import { expect, test } from 'claude-code/testing'

import { coverage, rarest, termsOf, weightsOf } from '../src/core/text/terms'

test('words that only frame a question about the past are dropped', () => {
  expect(termsOf("didn't we fix the ModuleNotFoundError last time?")).toEqual(['fix', 'modulenotfounderror'])
})

test('identifiers and error codes stay whole, case folded', () => {
  expect(termsOf('parse_ledger threw ENOENT in useVectors')).toEqual(['parse_ledger', 'threw', 'enoent', 'usevectors'])
})

test('a path or a flag splits into its words', () => {
  expect(termsOf('src/core/fuse.ts --max-tokens')).toEqual(['src', 'core', 'fuse', 'ts', 'max', 'tokens'])
})

test('a term is kept once, one-letter words go, and the list is capped', () => {
  expect(termsOf('cache Cache a b cache')).toEqual(['cache'])
  expect(termsOf('one two three four five six seven eight nine ten', 4)).toEqual(['one', 'two', 'three', 'four'])
})

test('the rarest terms are kept, in the order they were written', () => {
  const terms = ['file', 'test', 'zebrafish', 'build', 'quokka']
  expect(rarest(terms, [900, 700, 2, 400, 1], 3)).toEqual(['zebrafish', 'build', 'quokka'])
})

test('terms that no entry holds go before the rest, and a tie keeps the earlier term', () => {
  expect(rarest(['a1', 'b2', 'c3', 'd4'], [0, 5, 5, 5], 2)).toEqual(['b2', 'c3'])
})

test('a rare word weighs more than a common one, and a word no entry holds weighs nothing', () => {
  const [rare, common, none] = weightsOf([3, 5000, 0], 10_000)
  expect(rare!).toBeGreaterThan(common! * 5)
  expect(none).toBe(0)
})

test('an entry holding only the common words of a question covers little of it', () => {
  const terms = ['ledger', 'home', 'folder']
  const weights = weightsOf([40, 6000, 900], 10_000)
  expect(coverage('ls /home/vii/Documents/folder', terms, weights)).toBeLessThan(0.4)
  expect(coverage('the ledger skips the home folder', terms, weights)).toBe(1)
  expect(coverage('the ledger file', terms, weights)).toBeGreaterThan(0.4)
})

test('without weights every word counts alike', () => {
  expect(coverage('alpha beta', ['alpha', 'beta', 'gamma', 'delta'])).toBe(0.5)
  expect(coverage('anything', [])).toBe(0)
})

test('a list that fits is left as it is', () => {
  expect(rarest(['a1', 'b2'], [9, 0], 5)).toEqual(['a1', 'b2'])
})

test('a text with nothing but filler has no terms', () => {
  expect(termsOf('what was that again?')).toEqual([])
  expect(termsOf('')).toEqual([])
})
