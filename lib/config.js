import { constants } from 'node:fs';
import { open, readFile, lstat, mkdir, rename, unlink, copyFile, chmod, link } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { clientEntry, SERVER_NAME } from './constants.js';

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export function configPath(client, { platform = process.platform, home = os.homedir(), env = process.env } = {}) {
  const join = platform === 'win32' ? path.win32.join : path.posix.join;
  if (client === 'cursor') return join(home, '.cursor', 'mcp.json');
  if (client === 'claude-code') return env.CLAUDE_CONFIG_DIR ? join(env.CLAUDE_CONFIG_DIR, '.claude.json') : join(home, '.claude.json');
  if (client === 'codex') return join(env.CODEX_HOME || join(home, '.codex'), 'config.toml');
  if (client !== 'claude-desktop') throw new Error(`No config location for ${client}.`);
  if (platform === 'win32') return join(env.APPDATA || join(home, 'AppData', 'Roaming'), 'Claude', 'claude_desktop_config.json');
  if (platform === 'darwin') return join(home, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json');
  return join(env.XDG_CONFIG_HOME || join(home, '.config'), 'Claude', 'claude_desktop_config.json');
}

export async function readConfigSnapshot(file) {
  try {
    const stat = await lstat(file);
    if (!stat.isFile() || stat.isSymbolicLink()) {
      throw new Error(`Refusing to replace a symlink or non-file: ${file}. Update this configuration manually.`);
    }
    if (stat.size > 2 * 1024 * 1024) throw new Error(`Configuration is larger than 2 MiB: ${file}. Update it manually.`);
    return { exists: true, bytes: await readFile(file), mode: stat.mode & 0o777 };
  } catch (error) {
    if (error.code === 'ENOENT') return { exists: false, bytes: Buffer.alloc(0), mode: 0o600 };
    throw error;
  }
}

export function parseConfig(bytes, file) {
  let data;
  try { data = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, '')); }
  catch { throw new Error(`Invalid JSON in ${file}. The file was not changed. Fix the JSON or use the printed configuration manually.`); }
  if (!isObject(data) || (data.mcpServers !== undefined && !isObject(data.mcpServers))) {
    throw new Error(`Expected a JSON object and an object-valued mcpServers in ${file}. The file was not changed.`);
  }
  return data;
}

export function mergeConfig(data, entry, { replace = false } = {}) {
  const current = data.mcpServers?.[SERVER_NAME];
  if (current !== undefined && !isDeepStrictEqual(current, entry)) {
    if (!replace) throw new Error('A different localcommander entry already exists. Review it first; use --replace to replace only that entry.');
  }
  return { ...data, mcpServers: { ...data.mcpServers, [SERVER_NAME]: entry } };
}

export async function saveBackup(file, snapshot) {
  if (!snapshot.exists) return null;
  const backup = `${file}.localcommander-${new Date().toISOString().replace(/[:.]/g, '-')}-${randomUUID().slice(0, 8)}.bak`;
  await copyFile(file, backup, constants.COPYFILE_EXCL);
  // Configurations may contain credentials for unrelated servers. Backups stay private.
  if (process.platform !== 'win32') await chmod(backup, 0o600);
  return backup;
}

export async function installJsonConfig(client, { file = configPath(client), dryRun = false, replace = false, beforeCommit } = {}) {
  if (!['claude-desktop', 'cursor'].includes(client)) throw new Error('JSON installation is available for Claude Desktop and Cursor.');
  const desired = clientEntry(client);
  const inspect = async () => {
    const snapshot = await readConfigSnapshot(file);
    const data = snapshot.exists ? parseConfig(snapshot.bytes, file) : {};
    const merged = mergeConfig(data, desired, { replace });
    return { snapshot, data, merged };
  };
  if (dryRun) {
    const { data, merged } = await inspect();
    return { status: isDeepStrictEqual(data, merged) ? 'unchanged' : 'dry-run', file, entry: desired, backup: null };
  }
  await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  const lockPath = `${file}.localcommander.lock`;
  let lock;
  try { lock = await open(lockPath, 'wx', 0o600); }
  catch (error) {
    if (error.code === 'EEXIST') throw new Error(`Another setup may be writing ${file}. Try again after it finishes. If interrupted, inspect ${lockPath} before removing it.`);
    throw error;
  }
  const temporary = `${file}.localcommander-${randomUUID()}.tmp`;
  try {
    await lock.writeFile(`${process.pid}\n`);
    const { snapshot, data, merged } = await inspect();
    if (isDeepStrictEqual(data, merged)) return { status: 'unchanged', file, entry: desired, backup: null };
    const handle = await open(temporary, 'wx', 0o600);
    try {
      await handle.writeFile(`${JSON.stringify(merged, null, 2)}\n`, 'utf8');
      await handle.sync();
    } finally { await handle.close(); }
    const backup = await saveBackup(file, snapshot);
    if (beforeCommit) await beforeCommit();
    const latest = await readConfigSnapshot(file);
    if (latest.exists !== snapshot.exists || !latest.bytes.equals(snapshot.bytes)) {
      throw new Error(`Configuration changed while setup was running: ${file}. No setup changes were applied; run it again.`);
    }
    if (snapshot.exists) {
      // Replace atomically; the old content is available in the private backup.
      await rename(temporary, file);
    } else {
      // link is exclusive, so a newly-created file from another app is never overwritten.
      await link(temporary, file);
      await unlink(temporary);
    }
    return { status: 'installed', file, entry: desired, backup };
  } finally {
    await unlink(temporary).catch(error => { if (error.code !== 'ENOENT') throw error; });
    await lock.close();
    await unlink(lockPath);
  }
}
