/**
 * Atomic client configuration: read, backup, write and rollback the single
 * `agentwiki` gateway entry across known hosts and the generic stdio configuration export.
 *
 * All mutations go through temp-file + fsync + atomic rename. Before writing,
 * the current config hash is re-checked; a mismatch means someone changed the
 * file concurrently and the install aborts without overwriting.
 */
import { chmod, copyFile, lstat, mkdir, open, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { defaultAgentWikiHome, resolveOpenCodeConfigPath } from '../home.js';
import {
  detectOpenCodeMajorVersion,
  OPENCODE_MCP_EXECUTION_TIMEOUT_MS,
  type AgentClient,
} from '../agent-clients.js';
import { GATEWAY_MCP_NAME, gatewayCommand, hashConfig, looksLikeAgentWikiEntry } from './plan.js';
import {
  ensureGatewayRuntime,
  gatewayRuntimeCliPath,
  isLocalGatewayCli,
  readGatewayRuntime,
  type InstalledGatewayRuntime,
} from './gateway-runtime.js';

export interface ClientConfigPaths {
  configPath: string;
  backupPath: string;
}

/** Locate the config file for a given client under an isolated home. */
export function clientConfigPath(
  client: AgentClient,
  home: string = defaultAgentWikiHome(),
  env?: NodeJS.ProcessEnv,
): string {
  switch (client) {
    case 'codex':
      return join(home, '.codex', 'config.toml');
    case 'claude':
      // Claude Code reads MCP servers from ~/.claude.json (user scope), not
      // from ~/.claude/settings.json. Writing the gateway there makes it
      // visible to `claude mcp get` and to running sessions.
      return join(home, '.claude.json');
    case 'opencode':
      return resolveOpenCodeConfigPath(home, env);
    case 'workbuddy':
      return join(home, '.workbuddy', 'mcp.json');
    case 'generic':
      // Keep the export separate from runtime state, which may be archived.
      return join(home, '.config', 'agentwiki', 'mcp.json');
  }
}

export interface ClientSetupInstructions {
  configPath: string;
  configurationMode: 'host-config' | 'manual-import';
  hostActivationRequired: true;
  hostActivationSteps: string[];
}

/** File installation never proves that a running host has loaded or authorized MCP. */
export function clientSetupInstructions(client: AgentClient, home: string = defaultAgentWikiHome()): ClientSetupInstructions {
  const configPath = clientConfigPath(client, home);
  const name = { codex: 'Codex', claude: 'Claude Code', opencode: 'OpenCode', workbuddy: 'WorkBuddy', generic: '当前 Agent 客户端' }[client];
  return {
    configPath,
    configurationMode: client === 'generic' ? 'manual-import' : 'host-config',
    hostActivationRequired: true,
    hostActivationSteps: [
      ...(client === 'generic'
        ? [`将 ${configPath} 中的 mcpServers.agentwiki 导入当前客户端；若界面不支持导入 JSON，请创建 stdio MCP 服务并原样填写 command 和 args。`]
        : [client === 'workbuddy'
          ? '在 WorkBuddy 的「专家·技能·连接器 → 连接器 → 自定义连接器」中检查 agentwiki；首次接入或启动命令更新后，如提示需要信任，点击「信任」并确认服务和工具已启用。'
          : `在 ${name} 的 MCP 设置中检查并启用 agentwiki。`]),
      '按客户端提示授权运行本地 MCP 服务及使用工具；网站授权不会替代客户端授权。',
      `重新加载 ${name} 的 MCP 服务；如果没有重新加载入口或仍看不到工具，完全退出并重启客户端，然后开始新会话。`,
      '在当前客户端调用 onboard_status（空参数），检查当前 gateway.status 和 gateway.clientReloadRequired，按 gateway.recovery 处理连接或重载问题；顶层字段是历史安装记录，不用于验证当前身份或连接。',
      '调用 wiki_list_spaces 确认当前空间权限，再用 wiki_get_page 读取一篇有权限的已知页面并核对标题和内容；只有实际读取成功才能确认当前客户端接入可用。',
    ],
  };
}

export function backupPathFor(client: AgentClient, home: string = defaultAgentWikiHome()): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, '');
  return join(home, '.agentwiki-archive', `${client}-${stamp}`);
}

/** Read raw config text, or return null if absent. */
export async function readRawConfig(client: AgentClient, home: string = defaultAgentWikiHome()): Promise<string | null> {
  const path = clientConfigPath(client, home);
  try {
    return await readFile(path, 'utf8');
  } catch {
    return null;
  }
}

/** Snapshot the current config (or record its absence) for rollback. */
export async function backupConfig(client: AgentClient, home: string = defaultAgentWikiHome()): Promise<string> {
  const dest = backupPathFor(client, home);
  const dir = dirname(dest);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await chmod(dir, 0o700);
  const src = clientConfigPath(client, home);
  if (existsSync(src)) {
    await copyFile(src, dest);
  } else {
    // Record that there was no prior config.
    await writeFile(dest, '', { encoding: 'utf8', mode: 0o600 });
  }
  await chmod(dest, 0o600);
  return dest;
}

/**
 * Write the gateway entry atomically. Aborts with CONFIG_CONFLICT if the config
 * hash changed since preflight. Returns a rollback function that restores the
 * backup.
 */
export async function installGatewayEntry(
  client: AgentClient,
  connectionId: string,
  expectedHash: string,
  home: string = defaultAgentWikiHome(),
  serverBaseUrl?: string,
  openCodeMajor?: 1 | 2,
  runtime?: InstalledGatewayRuntime,
): Promise<{ backupPath: string; rollback: () => Promise<void>; runtime: InstalledGatewayRuntime }> {
  const configPath = clientConfigPath(client, home);

  const { current, originalBackup } = await inspectConfirmedConfig(client, connectionId, expectedHash, home);
  if (originalBackup) {
    // The runtime was installed before the config was written; a retry reads it
    // back instead of downloading the package again.
    const installed = await readGatewayRuntime(home) ?? await ensureGatewayRuntime({ home });
    return { backupPath: originalBackup, rollback: async () => undefined, runtime: installed };
  }

  // Install the pinned package once, before any host configuration points at it.
  // Hosts then start an absolute local CLI and never resolve a package at launch.
  const installed = runtime ?? await ensureGatewayRuntime({ home });
  const backup = await backupConfig(client, home);
  const next = await buildConfigWithGateway(
    client,
    current,
    connectionId,
    installed,
    home,
    serverBaseUrl,
    openCodeMajor ?? (client === 'opencode' ? installedOpenCodeMajor() : undefined),
  );
  await writeAtomically(configPath, next, 0o600, current);

  return {
    backupPath: backup,
    rollback: rollbackFromBackup(configPath, backup),
    runtime: installed,
  };
}

/** Recheck inside the installation lock before moving any active local state. */
export async function assertConfirmedGatewayConfig(
  client: AgentClient,
  connectionId: string,
  expectedHash: string,
  home: string,
): Promise<void> {
  await inspectConfirmedConfig(client, connectionId, expectedHash, home);
}

async function inspectConfirmedConfig(client: AgentClient, connectionId: string, expectedHash: string, home: string) {
  const current = await readRawConfig(client, home);
  if (hasUnknownGatewayEntry(client, current)) {
    throw new Error('CONFIG_CONFLICT: an unrelated entry already occupies the agentwiki MCP name');
  }
  if (hashConfig(current ?? '') === expectedHash) return { current, originalBackup: null };
  if (current !== null && await hasExactGatewayEntry(client, current, connectionId)) {
    const originalBackup = await findBackupMatchingHash(client, home, expectedHash);
    if (originalBackup) return { current, originalBackup };
  }
  throw new Error('CONFIG_CONFLICT: client configuration changed since preflight');
}

/**
 * Remove only the `agentwiki` gateway entry from the client config, preserving
 * every other key or TOML block byte-for-byte. Returns { removed: false } when
 * the file is absent or contains no gateway entry. This is the symmetric
 * inverse of {@link installGatewayEntry} and is used by `uninstall`.
 */
export async function removeGatewayEntry(
  client: AgentClient,
  home: string = defaultAgentWikiHome(),
): Promise<{ removed: boolean }> {
  const configPath = clientConfigPath(client, home);
  const current = await readRawConfig(client, home);
  if (current === null) return { removed: false };
  const next = removeGatewayFromConfig(client, current);
  if (next === null) return { removed: false };
  await writeAtomically(configPath, next, 0o600);
  return { removed: true };
}

function removeGatewayFromConfig(client: AgentClient, current: string): string | null {
  switch (client) {
    case 'codex':
      return removeTomlGateway(current);
    case 'claude':
    case 'workbuddy':
    case 'generic':
      return removeOwnedJsonGateway(current, ['mcpServers']);
    case 'opencode':
      return removeOwnedOpenCodeGateway(current);
  }
}

function removeTomlGateway(current: string): string | null {
  return filterTomlMcpBlocks(current, (name, block) => (
    name === GATEWAY_MCP_NAME && block.toLowerCase().includes('agentwiki-local-sync')
  ));
}

function removeOwnedJsonGateway(current: string, path: string[]): string | null {
  let config: Record<string, unknown>;
  try {
    config = JSON.parse(current) as Record<string, unknown>;
  } catch {
    return null;
  }
  let container: Record<string, unknown> = config;
  for (let i = 0; i < path.length - 1; i++) {
    const next = container[path[i]] as Record<string, unknown> | undefined;
    if (!next || typeof next !== 'object') return null;
    container = next;
  }
  const servers = container[path[path.length - 1]] as Record<string, unknown> | undefined;
  if (!servers || typeof servers !== 'object') return null;
  let removed = false;
  const text = JSON.stringify(servers[GATEWAY_MCP_NAME]) ?? '';
  if (text.toLowerCase().includes('agentwiki-local-sync')) {
    delete servers[GATEWAY_MCP_NAME];
    removed = true;
  }
  if (!removed) return null;
  return JSON.stringify(config, null, 2) + '\n';
}

function escapeTomlString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function rollbackFromBackup(configPath: string, backup: string): () => Promise<void> {
  return async () => {
    if (!existsSync(backup)) return;
    const data = await readFile(backup, 'utf8');
    if (data.length > 0) {
      await writeAtomically(configPath, data, 0o600);
    } else {
      const { unlink } = await import('node:fs/promises');
      await unlink(configPath).catch(() => undefined);
    }
  };
}

/**
 * A retry may reuse a backup only when its bytes still hash to the confirmed
 * pre-install configuration. Retired receipt files are ignored.
 */
async function findBackupMatchingHash(
  client: AgentClient,
  home: string,
  expectedHash: string,
): Promise<string | null> {
  const root = join(home, '.agentwiki-archive');
  const directory = await lstat(root).catch(() => null);
  if (!directory?.isDirectory() || directory.isSymbolicLink()) return null;
  if (process.platform !== 'win32' && ((directory.mode & 0o077) !== 0 || directory.uid !== process.getuid?.())) return null;
  const names = (await readdir(root).catch(() => []))
    .filter((value) => value.startsWith(`${client}-`) && !value.endsWith('.gateway-install.json'))
    .sort()
    .reverse();
  for (const name of names) {
    const backup = join(root, name);
    try {
      const info = await lstat(backup);
      if (!info.isFile() || info.isSymbolicLink()) continue;
      if (process.platform !== 'win32' && ((info.mode & 0o077) !== 0 || info.uid !== process.getuid?.())) continue;
      if (hashConfig(await readFile(backup, 'utf8')) === expectedHash) return backup;
    } catch {
      // An unreadable or changed backup cannot authorize a retry.
    }
  }
  return null;
}

async function hasExactGatewayEntry(client: AgentClient, current: string, connectionId: string): Promise<boolean> {
  const entry = extractEntryNames(client, current).find(([name]) => name === GATEWAY_MCP_NAME)?.[1];
  if (!entry) return false;
  const tail = ['gateway', '--connection', connectionId];
  if (!tail.every((part) => entry.includes(part))) return false;
  // Both the local runtime and the retired npx shape are owned entries; a
  // retry upgrades the retired shape to the local runtime.
  return isLocalGatewayCli(entry) || entry.includes('agentwiki-local-sync');
}

/** Build the post-install config text for each client format. */
async function buildConfigWithGateway(
  client: AgentClient,
  current: string | null,
  connectionId: string,
  runtime: InstalledGatewayRuntime,
  home: string,
  serverBaseUrl?: string,
  openCodeMajor?: 1 | 2,
): Promise<string> {
  const command = gatewayCommand(runtime, connectionId);
  switch (client) {
    case 'codex':
      return buildToml(current, command, serverBaseUrl);
    case 'workbuddy':
    case 'claude':
    case 'generic':
      return buildJson(client, current, command, serverBaseUrl);
    case 'opencode':
      if (openCodeMajor === undefined) throw new Error('OpenCode major version is required');
      return buildOpenCodeJson(current, command, serverBaseUrl, openCodeMajor, home);
  }
}

function buildToml(current: string | null, command: string[], serverBaseUrl?: string): string {
  // Codex uses TOML MCP servers. Remove old AgentWiki blocks, add the gateway.
  const text = current ?? '';
 // Split into blocks by [mcp_servers.NAME] headers, keeping non-MCP content intact.
 const filtered = filterTomlMcpBlocks(text, (name, block) => (
   name === GATEWAY_MCP_NAME || looksLikeAgentWikiEntry(name, block, serverBaseUrl)
 ));
 const base = (filtered ?? text).trimEnd();
  const [cmd, ...args] = command;
  const argsStr = args.map((a) => `"${escapeTomlString(a)}"`).join(', ');
  return `${base}\n[mcp_servers.${GATEWAY_MCP_NAME}]\ncommand = "${escapeTomlString(cmd)}"\nargs = [${argsStr}]\n`;
}

function buildJson(client: AgentClient, current: string | null, command: string[], serverBaseUrl: string | undefined): string {
  let config: Record<string, unknown> = {};
  if (current) {
    try {
      config = JSON.parse(current) as Record<string, unknown>;
    } catch (error) {
      throw new Error(`CONFIG_NOT_WRITABLE: ${client} configuration is not valid JSON`, { cause: error });
    }
  }
  if (!isJsonObject(config)) {
    throw new Error(`CONFIG_NOT_WRITABLE: ${client} configuration must be a JSON object`);
  }
  if (config.mcpServers !== undefined && !isJsonObject(config.mcpServers)) {
    throw new Error(`CONFIG_NOT_WRITABLE: ${client} mcpServers must be an object`);
  }
  const mcpServers = (config.mcpServers ?? {}) as Record<string, unknown>;
  // Remove old AgentWiki entries, including the retired npx launch shape.
  for (const key of Object.keys(mcpServers)) {
    const entry = mcpServers[key];
    const text = JSON.stringify(entry);
    if (key === GATEWAY_MCP_NAME || looksLikeAgentWikiEntry(key, text, serverBaseUrl)) delete mcpServers[key];
  }
  const [cmd, ...args] = command;
  mcpServers[GATEWAY_MCP_NAME] = { command: cmd, args };
  config.mcpServers = mcpServers;
  return JSON.stringify(config, null, 2) + '\n';
}

function buildOpenCodeJson(
  current: string | null,
  command: string[],
  serverBaseUrl: string | undefined,
  major: 1 | 2,
  home: string,
): string {
  let config: Record<string, unknown> = {};
  if (current) {
    try {
      config = JSON.parse(current) as Record<string, unknown>;
    } catch (error) {
      throw new Error('CONFIG_NOT_WRITABLE: OpenCode configuration is not valid JSON', { cause: error });
    }
  }
  if (!isJsonObject(config)) {
    throw new Error('CONFIG_NOT_WRITABLE: OpenCode configuration must be a JSON object');
  }
  if (config.mcp !== undefined && !isJsonObject(config.mcp)) {
    throw new Error('CONFIG_NOT_WRITABLE: OpenCode mcp configuration must be an object');
  }
  const mcp = (config.mcp ?? {}) as Record<string, unknown>;
  if (mcp.servers !== undefined && !isJsonObject(mcp.servers)) {
    throw new Error('CONFIG_NOT_WRITABLE: OpenCode mcp.servers configuration must be an object');
  }
  const v1Entries = Object.fromEntries(Object.entries(mcp).filter(([key]) => key !== 'servers'));
  const v2Entries = { ...((mcp.servers ?? {}) as Record<string, unknown>) };
  const entries = major === 1 ? { ...v1Entries, ...v2Entries } : v2Entries;
  for (const key of Object.keys(entries)) {
    const entry = entries[key];
    const text = JSON.stringify(entry);
    if (key === GATEWAY_MCP_NAME || looksLikeAgentWikiEntry(key, text, serverBaseUrl)) delete entries[key];
  }
  entries[GATEWAY_MCP_NAME] = {
    type: 'local',
    command,
    // Pin AGENTWIKI_HOME so sandboxed OpenCode hosts (e.g. SuperWagie's
    // opencode-private HOME/USERPROFILE) still resolve this `.agentwiki` store.
    environment: { AGENTWIKI_HOME: home },
    ...(major === 1
      ? { enabled: true, timeout: OPENCODE_MCP_EXECUTION_TIMEOUT_MS }
      : { disabled: false, timeout: { execution: OPENCODE_MCP_EXECUTION_TIMEOUT_MS } }),
  };
  if (major === 1) {
    config.mcp = entries;
  } else {
    const preservedMcp = { ...mcp };
    delete preservedMcp.servers;
    for (const [key, entry] of Object.entries(v1Entries)) {
      const text = JSON.stringify(entry);
      if (key === GATEWAY_MCP_NAME || looksLikeAgentWikiEntry(key, text, serverBaseUrl)) {
        delete preservedMcp[key];
      }
    }
    config.mcp = { ...preservedMcp, servers: entries };
  }
  return JSON.stringify(config, null, 2) + '\n';
}

function installedOpenCodeMajor(): 1 | 2 {
  return detectOpenCodeMajorVersion((command, args, options) => (
    spawnSync(command, args, { stdio: 'pipe', ...options })
  ));
}

function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function removeOwnedOpenCodeGateway(current: string): string | null {
  let config: Record<string, unknown>;
  try {
    config = JSON.parse(current) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (!isJsonObject(config.mcp)) return null;
  const mcp = config.mcp;
  let removed = false;
  const direct = mcp[GATEWAY_MCP_NAME];
  if ((JSON.stringify(direct) ?? '').toLowerCase().includes('agentwiki-local-sync')) {
    delete mcp[GATEWAY_MCP_NAME];
    removed = true;
  }
  if (isJsonObject(mcp.servers)) {
    const nested = mcp.servers[GATEWAY_MCP_NAME];
    if ((JSON.stringify(nested) ?? '').toLowerCase().includes('agentwiki-local-sync')) {
      delete mcp.servers[GATEWAY_MCP_NAME];
      removed = true;
    }
  }
  return removed ? JSON.stringify(config, null, 2) + '\n' : null;
}

async function writeAtomically(path: string, contents: string, mode: 0o600, expectedContents?: string | null): Promise<void> {
  const directory = dirname(path);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    const file = await open(temporary, 'w', mode);
    try {
      await file.writeFile(contents, { encoding: 'utf8' });
      await file.sync();
    } finally {
      await file.close();
    }
    await chmod(temporary, mode);
    if (expectedContents !== undefined) {
      const current = await readFile(path, 'utf8').catch((error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT') return null;
        throw error;
      });
      if (current !== expectedContents)
        throw new Error('CONFIG_CONFLICT: client configuration changed before commit');
    }
    await rename(temporary, path);
  } catch (error) {
    await unlink(temporary).catch(() => undefined);
    throw error;
  }
}

/** Scan a config for old AgentWiki entries and conflicts. */
export async function analyzeConfig(
  client: AgentClient,
  home: string = defaultAgentWikiHome(),
  serverBaseUrl?: string,
): Promise<{ hash: string; oldEntries: string[]; hasConflict: boolean }> {
  const raw = await readRawConfig(client, home);
  const hash = raw !== null ? hashConfig(raw) : hashConfig('');
  if (raw !== null && client !== 'codex') {
    try {
      const config = JSON.parse(raw) as unknown;
      if (!isJsonObject(config)) throw new Error('configuration root must be an object');
      if (client !== 'opencode' && config.mcpServers !== undefined && !isJsonObject(config.mcpServers)) {
        throw new Error('Claude mcpServers must be an object');
      }
      if (client === 'opencode') {
        if (config.mcp !== undefined && !isJsonObject(config.mcp)) {
          throw new Error('OpenCode mcp must be an object');
        }
        if (isJsonObject(config.mcp) && config.mcp.servers !== undefined && !isJsonObject(config.mcp.servers)) {
          throw new Error('OpenCode mcp.servers must be an object');
        }
      }
    } catch (error) {
      throw new Error(`CONFIG_NOT_WRITABLE: ${client} configuration is not valid JSON`, { cause: error });
    }
  }
  const oldEntries: string[] = [];
  const hasConflict = hasUnknownGatewayEntry(client, raw);

  const entryNames = extractEntryNames(client, raw);
  for (const [name, text] of entryNames) {
    if (name === GATEWAY_MCP_NAME) continue;
    if (looksLikeAgentWikiEntry(name, text, serverBaseUrl)) {
      oldEntries.push(name);
    }
  }

  return { hash, oldEntries, hasConflict };
}

function filterTomlMcpBlocks(
  current: string,
  shouldRemove: (name: string, block: string) => boolean,
): string | null {
  const sections = [...current.matchAll(/^\[([^\]\r\n]+)\]\s*$/gm)];
  const removals: Array<{ start: number; end: number }> = [];
  for (let index = 0; index < sections.length; index += 1) {
    const section = sections[index];
    const topLevel = section[1].match(/^mcp_servers\.([A-Za-z0-9_-]+)$/);
    if (!topLevel) continue;
    const name = topLevel[1];
    const nestedPrefix = `mcp_servers.${name}.`;
    let nextIndex = index + 1;
    while (nextIndex < sections.length && sections[nextIndex][1].startsWith(nestedPrefix)) {
      nextIndex += 1;
    }
    const start = section.index ?? 0;
    const end = sections[nextIndex]?.index ?? current.length;
    const block = current.slice(start, end);
    if (shouldRemove(name, block)) removals.push({ start, end });
  }
  if (removals.length === 0) return null;
  let cursor = 0;
  const parts: string[] = [];
  for (const removal of removals) {
    parts.push(current.slice(cursor, removal.start));
    cursor = removal.end;
  }
  parts.push(current.slice(cursor));
  return parts.join('').replace(/\n{3,}/g, '\n\n').replace(/\n+$/g, '\n').trimEnd() + '\n';
}

function hasUnknownGatewayEntry(client: AgentClient, raw: string | null): boolean {
  return extractEntryNames(client, raw).some(([name, text]) => (
    name === GATEWAY_MCP_NAME && !text.includes('agentwiki-local-sync')
  ));
}

function extractEntryNames(client: AgentClient, raw: string | null): Array<[string, string]> {
  if (!raw) return [];
  const entries: Array<[string, string]> = [];
  try {
    if (client === 'opencode') {
      const config = JSON.parse(raw) as Record<string, unknown>;
      const mcp = isJsonObject(config.mcp) ? config.mcp : {};
      const servers = isJsonObject(mcp.servers) ? mcp.servers : {};
      for (const [name, value] of [
        ...Object.entries(mcp).filter(([name]) => name !== 'servers'),
        ...Object.entries(servers),
      ]) {
        entries.push([name, JSON.stringify(value)]);
      }
    } else if (client !== 'codex') {
      const config = JSON.parse(raw) as Record<string, unknown>;
      const servers = (config.mcpServers as Record<string, unknown>) ?? {};
      for (const [name, value] of Object.entries(servers)) {
        entries.push([name, JSON.stringify(value)]);
      }
    } else {
      // Codex TOML: extract [mcp_servers.NAME] blocks naively.
      const re = /\[mcp_servers\.([A-Za-z0-9_-]+)\]/g;
      let match: RegExpExecArray | null;
      while ((match = re.exec(raw)) !== null) {
        const name = match[1];
        const blockStart = match.index;
        const nextBlock = raw.indexOf('[mcp_servers.', blockStart + 1);
        const block = nextBlock === -1 ? raw.slice(blockStart) : raw.slice(blockStart, nextBlock);
        entries.push([name, block]);
      }
    }
  } catch {
    // malformed config
  }
  return entries;
}

/**
 * Read back the launch a host will execute. The entry must still be the owned
 * local runtime, not a retired npx wrapper or a changed command.
 */
export async function readGatewayLaunch(
  client: AgentClient,
  home: string,
  connectionId: string,
): Promise<{ command: string; args: string[]; environment?: Record<string, string> }> {
  const current = await readRawConfig(client, home);
  if (current === null) throw new Error('CONFIG_NOT_WRITABLE: client configuration is missing');
  const entry = extractGatewayLaunch(client, current);
  const installed = await readGatewayRuntime(home);
  if (!installed) throw new Error('CONFIG_NOT_WRITABLE: gateway runtime is not installed');
  const expected = gatewayCommand(installed, connectionId);
  if (entry.command !== expected[0] || entry.args.length !== expected.length - 1
    || !expected.slice(1).every((part, index) => entry.args[index] === part)) {
    throw new Error('CONFIG_NOT_WRITABLE: gateway runtime does not match the installed connection');
  }
  return entry;
}

/** The gateway CLI recorded under this home, or null when not installed yet. */
export async function readInstalledGatewayCli(home: string): Promise<string | null> {
  return (await readGatewayRuntime(home))?.cliPath ?? null;
}

export { gatewayRuntimeCliPath };

function extractEnvironment(value: unknown): Record<string, string> | undefined {
  if (!isJsonObject(value)) return undefined;
  const result: Record<string, string> = {};
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === 'string') result[key] = item;
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

function extractGatewayLaunch(client: AgentClient, current: string): { command: string; args: string[]; environment?: Record<string, string> } {
  if (client === 'codex') {
    const block = extractEntryNames('codex', current).find(([name]) => name === GATEWAY_MCP_NAME)?.[1];
    const command = block?.match(/^command\s*=\s*"((?:[^"\\]|\\.)*)"\s*$/m)?.[1];
    const argsText = block?.match(/^args\s*=\s*\[([\s\S]*?)\]/m)?.[1];
    if (!command || argsText === undefined) throw new Error('CONFIG_NOT_WRITABLE: Codex gateway entry is incomplete');
    const args = [...argsText.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((match) => unescapeTomlString(match[1]));
    return { command: unescapeTomlString(command), args };
  }
  let entry: unknown;
  try {
    const config = JSON.parse(current) as Record<string, unknown>;
    if (client === 'opencode') {
      const mcp = isJsonObject(config.mcp) ? config.mcp : {};
      const servers = isJsonObject(mcp.servers) ? mcp.servers : {};
      entry = servers[GATEWAY_MCP_NAME] ?? mcp[GATEWAY_MCP_NAME];
      if (isJsonObject(entry)) {
        const command = entry.command;
        const [cmd, ...args] = Array.isArray(command) ? command : [];
        if (typeof cmd === 'string' && args.every((part) => typeof part === 'string')) {
          const environment = extractEnvironment(entry.environment);
          return environment ? { command: cmd, args, environment } : { command: cmd, args };
        }
      }
    } else {
      const servers = isJsonObject(config.mcpServers) ? config.mcpServers : {};
      entry = servers[GATEWAY_MCP_NAME];
      if (isJsonObject(entry) && typeof entry.command === 'string' && Array.isArray(entry.args)
        && entry.args.every((part) => typeof part === 'string')) {
        const environment = extractEnvironment(entry.env);
        return environment ? { command: entry.command, args: entry.args, environment } : { command: entry.command, args: entry.args };
      }
    }
  } catch {
    // Fall through to a uniform error below.
  }
  throw new Error('CONFIG_NOT_WRITABLE: gateway entry is incomplete');
}

function unescapeTomlString(value: string): string {
  return value.replace(/\\([\\"])/g, '$1');
}
