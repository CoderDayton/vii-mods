import type { EntryKind } from '../types'

// The numbers the ranking turns on, in one place so they can be scored against a set of questions.
export type Tuning = {
  // The share of meaning in the fused score when both lists stand out alike.
  balance: number
  // The share of meaning stays inside these while both lists hold entries, so neither is silenced.
  minBalance: number
  maxBalance: number
  // The cosine similarity that scales to 0. Entries below it get nothing from meaning.
  meaningFloor: number
  kindWeight: Record<EntryKind, number>
  subAgentWeight: number
  // A session scoring under this share of the best one is left out, unless an entry of it holds every word
  // of the question or is close to it in meaning, or the question names its project folder.
  minShare: number
  // What a session's score is multiplied by when the question names its project folder.
  projectBoost: number
  inSession: InSessionTuning
}

// For the matches inside one session.
export type InSessionTuning = {
  // The shares of BM25 and of meaning in the score; the rest is the share of the question's words held.
  words: number
  meaning: number
  // The cosine similarity that scales to 0.
  meaningFloor: number
  // How many entries count as matches by meaning alone.
  nearest: number
  // The share of the best score a match must reach, and how many are shown at most.
  minShare: number
  most: number
}

const CODE_WEIGHT = 0.85

export const DEFAULT_TUNING: Tuning = {
  balance: 0.5,
  minBalance: 0.15,
  maxBalance: 0.85,
  meaningFloor: 0.5,
  kindWeight: { user: 1.15, error: 1.15, assistant: 1, summary: 0.95, thinking: 0.9, cmd: CODE_WEIGHT, edit: CODE_WEIGHT, call: 0.7, result: 0.6, image: 1 },
  subAgentWeight: 0.9,
  minShare: 0.6,
  projectBoost: 1.3,
  inSession: { words: 0.15, meaning: 0.15, meaningFloor: 0.4, nearest: 10, minShare: 0.4, most: 15 },
}

// For a question about the past. Its answer is something Claude said; a prompt that sounds like the question
// is seldom one. Its topic words already filter it, so a prompt is ranked below the answers, not left out.
export const ASKED_TUNING: Tuning = { ...DEFAULT_TUNING, minShare: 0.4, kindWeight: { ...DEFAULT_TUNING.kindWeight, user: 0.4, assistant: 1.15 } }
