import { TOOL_NAME } from '../call'
import type { EntryKind } from '../types'

// An earlier call of this tool, or what it returned: it holds every word of the question it was asked, and
// nothing that the entries it quotes do not say themselves.
export const isEcho = (entry: { kind: EntryKind; text: string }): boolean => (entry.kind === 'call' || entry.kind === 'result') && entry.text.startsWith(TOOL_NAME)
