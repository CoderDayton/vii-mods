import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import type { PluginOptions } from 'claude-code'

import { cliEnv } from '../core/call'
import { readOptions } from '../core/options'

type Env = Readonly<Record<string, string | undefined>>

// The lookback plugin's options in Claude Code's user settings, as the variables the mod hands the CLI.
// Empty when there is no settings file, it does not parse, or it holds no lookback options.
const pluginEnv = (env: Env): Record<string, string> => {
  const dir = env.CLAUDE_CONFIG_DIR || (env.HOME === undefined ? undefined : join(env.HOME, '.claude'))
  if (dir === undefined) return {}
  let settings: unknown
  try {
    settings = JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8'))
  } catch {
    return {}
  }
  const configs = (settings as { pluginConfigs?: unknown } | null)?.pluginConfigs
  if (typeof configs !== 'object' || configs === null) return {}
  const entry = Object.entries(configs).find(([key]) => key.startsWith('lookback@'))?.[1] as { options?: unknown } | undefined
  const options = entry?.options
  return typeof options === 'object' && options !== null ? cliEnv(readOptions(options as PluginOptions)) : {}
}

// The environment with the plugin settings filling what it leaves unset, so a command run by hand sees what
// the mod would pass it. A variable that is set wins, even when empty.
export const withPluginSettings = (env: Env): Env => {
  const set = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== undefined))
  return { ...pluginEnv(env), ...set }
}
