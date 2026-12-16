import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  defaultAgentWikiHome,
  resolveOpenCodeConfigDir,
  resolveOpenCodeConfigPath,
} from './home.js';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('home and OpenCode config path resolution', () => {
  it('uses an absolute AGENTWIKI_HOME when set and falls back to homedir otherwise', () => {
    const customHome = resolve('/tmp/real-user-profile');
    expect(defaultAgentWikiHome({ AGENTWIKI_HOME: customHome })).toBe(customHome);
    expect(defaultAgentWikiHome({ AGENTWIKI_HOME: 'relative/path' })).toBe(homedir());
    expect(defaultAgentWikiHome({})).toBe(homedir());
  });

  it('prefers OPENCODE_CONFIG_DIR over XDG_CONFIG_HOME over <home>/.config/opencode', () => {
    const home = resolve('/tmp/real-user-profile');
    const privateConfig = resolve('/tmp/openchamber/opencode-private/config');
    const xdgConfig = resolve('/tmp/xdg-config');

    expect(resolveOpenCodeConfigDir(home, {
      AGENTWIKI_HOME: home,
      OPENCODE_CONFIG_DIR: privateConfig,
      XDG_CONFIG_HOME: xdgConfig,
    })).toBe(privateConfig);
    expect(resolveOpenCodeConfigPath(home, {
      AGENTWIKI_HOME: home,
      OPENCODE_CONFIG_DIR: privateConfig,
      XDG_CONFIG_HOME: xdgConfig,
    })).toBe(join(privateConfig, 'opencode.json'));

    expect(resolveOpenCodeConfigDir(home, {
      AGENTWIKI_HOME: home,
      XDG_CONFIG_HOME: xdgConfig,
    })).toBe(join(xdgConfig, 'opencode'));

    expect(resolveOpenCodeConfigDir(home, {})).toBe(join(home, '.config', 'opencode'));
  });

  it('ignores ambient OPENCODE_CONFIG_DIR and XDG_CONFIG_HOME when an isolated fixture home is passed', () => {
    const isolatedHome = resolve('/tmp/isolated-fixture-home');
    const ambientConfig = resolve('/tmp/openchamber/opencode-private/config');
    const ambientXdg = resolve('/tmp/ambient-xdg');

    vi.stubEnv('AGENTWIKI_HOME', resolve('/tmp/active-host-home'));
    vi.stubEnv('OPENCODE_CONFIG_DIR', ambientConfig);
    vi.stubEnv('XDG_CONFIG_HOME', ambientXdg);

    expect(resolveOpenCodeConfigPath(isolatedHome)).toBe(
      join(isolatedHome, '.config', 'opencode', 'opencode.json'),
    );
    expect(resolveOpenCodeConfigPath()).toBe(join(ambientConfig, 'opencode.json'));
  });
});
