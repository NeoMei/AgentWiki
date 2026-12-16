import { homedir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';

/**
 * Resolve the home directory that owns `.agentwiki/`.
 *
 * Honors an absolute `AGENTWIKI_HOME` so sandboxed hosts (such as SuperWagie
 * Desktop's `opencode-private` runtime) can isolate `HOME`/`USERPROFILE`
 * without splitting `.agentwiki` credentials, connections, or runtime state.
 */
export function defaultAgentWikiHome(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.AGENTWIKI_HOME?.trim();
  if (configured && isAbsolute(configured)) return resolve(configured);
  return homedir();
}

/**
 * Resolve OpenCode's global configuration directory following OpenCode 2 rules:
 * `OPENCODE_CONFIG_DIR` > `$XDG_CONFIG_HOME/opencode` > `<home>/.config/opencode`.
 *
 * When `env` is omitted and the caller passed an isolated `home` that differs
 * from the active environment home, ambient `OPENCODE_CONFIG_DIR` and
 * `XDG_CONFIG_HOME` variables are ignored so isolated fixtures never escape
 * their temporary home.
 */
export function resolveOpenCodeConfigDir(
  home?: string,
  env?: NodeJS.ProcessEnv,
): string {
  const sourceEnv = env ?? process.env;
  const effectiveHome = home ?? defaultAgentWikiHome(sourceEnv);
  const honorEnvOverrides = env !== undefined
    || home === undefined
    || resolve(home) === resolve(defaultAgentWikiHome(sourceEnv));

  if (honorEnvOverrides) {
    const configDir = sourceEnv.OPENCODE_CONFIG_DIR?.trim();
    if (configDir && isAbsolute(configDir)) return resolve(configDir);

    const xdgConfigHome = sourceEnv.XDG_CONFIG_HOME?.trim();
    if (xdgConfigHome && isAbsolute(xdgConfigHome)) {
      return join(resolve(xdgConfigHome), 'opencode');
    }
  }

  return join(effectiveHome, '.config', 'opencode');
}

export function resolveOpenCodeConfigPath(
  home?: string,
  env?: NodeJS.ProcessEnv,
): string {
  return join(resolveOpenCodeConfigDir(home, env), 'opencode.json');
}
