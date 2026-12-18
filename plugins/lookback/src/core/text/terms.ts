export const MAX_TERMS = 8

// Words that frame a question about the past or only hold a sentence together. None of them says what the
// question is about.
const FILLER = new Set(
  (
    'a an the this that these those it its is are was were be been am do does did didn have has had i you we us our my me ' +
    'and or but not no yes so if then than there here to of in on at by for with from as into about ' +
    'what which who whom whose how why when where can could would should will shall may might must ' +
    'last time ago again already remember earlier before previously ever just also very'
  ).split(' '),
)

// The words of a text to look for as keywords: lower case, identifiers whole, a path or a flag split at its
// punctuation, filler and one-letter words left out, each word once.
export const termsOf = (text: string, max: number = MAX_TERMS): string[] => {
  const seen = new Set<string>()
  for (const word of text.toLowerCase().match(/[a-z0-9_]+/g) ?? []) {
    if (word.length > 1 && !FILLER.has(word)) seen.add(word)
  }
  return [...seen].slice(0, max)
}

// The `max` terms held by the fewest entries, in their own order. `counts[i]` is how many entries hold
// `terms[i]`; a term held by none is the first to go, and a tie goes to the earlier term.
export const rarest = (terms: readonly string[], counts: readonly number[], max: number): string[] => {
  if (terms.length <= max) return [...terms]
  const held = (i: number): number => (counts[i] ?? 0) || Infinity
  const keep = new Set(
    terms
      .map((_, i) => i)
      .sort((a, b) => held(a) - held(b) || a - b)
      .slice(0, max),
  )
  return terms.filter((_, i) => keep.has(i))
}

// How much each term tells: a term held by fewer of the `total` entries weighs more. A term held by none
// weighs 0, so a word that matches nothing does not lower every entry alike.
export const weightsOf = (counts: readonly number[], total: number): number[] =>
  counts.map(c => ((c ?? 0) <= 0 ? 0 : Math.log((total + 1) / (c + 1)) + 0.1))

// The share of the question's weight in the terms the text holds, 0 to 1. Without weights every term counts
// alike.
export const coverage = (text: string, terms: readonly string[], weights: readonly number[] = []): number => {
  const lower = text.toLowerCase()
  let held = 0
  let whole = 0
  terms.forEach((t, i) => {
    const w = weights[i] ?? 1
    whole += w
    if (lower.includes(t)) held += w
  })
  return whole === 0 ? 0 : held / whole
}

// False for an empty list: a question with no words is held by nothing.
export const holdsEvery = (text: string, terms: readonly string[]): boolean => {
  const lower = text.toLowerCase()
  return terms.length > 0 && terms.every(t => lower.includes(t))
}
