import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, readdir, lstat, symlink, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { configPath, installJsonConfig } from '../lib/config.js';
import { clientEntry, MCP_URL, RELEASE_SPEC } from '../lib/constants.js';

async function fixture(t) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'localcommander-config-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return { directory, file: path.join(directory, 'mcp.json') };
}

test('JSON setup preserves unrelated settings and stores an exact private backup', async t => {
  const { directory, file } = await fixture(t);
  const original = '{\n "theme": "dark", "mcpServers": {"existing":{"command":"original","env":{"EXAMPLE":"test-fixture"}}}\n}\n';
  await writeFile(file, original);
  const result = await installJsonConfig('cursor', { file });
  assert.equal(result.status, 'installed');
  assert.equal(await readFile(result.backup, 'utf8'), original);
  const updated = JSON.parse(await readFile(file, 'utf8'));
  assert.equal(updated.theme, 'dark');
  assert.deepEqual(updated.mcpServers.existing, { command: 'original', env: { EXAMPLE: 'test-fixture' } });
  assert.deepEqual(updated.mcpServers.localcommander, { url: MCP_URL });
  assert.equal((await readdir(directory)).filter(name => /\.lock$|\.tmp$/.test(name)).length, 0);
  if (process.platform !== 'win32') assert.equal((await lstat(result.backup)).mode & 0o777, 0o600);
});

test('re-running matching JSON setup is idempotent and does not create a backup', async t => {
  const { directory, file } = await fixture(t);
  await installJsonConfig('cursor', { file });
  const first = await readFile(file, 'utf8');
  const result = await installJsonConfig('cursor', { file });
  assert.equal(result.status, 'unchanged');
  assert.equal(result.backup, null);
  assert.equal(await readFile(file, 'utf8'), first);
  assert.deepEqual(await readdir(directory), ['mcp.json']);
});

test('dry-run creates neither parent directory nor lock/config files', async t => {
  const { directory } = await fixture(t);
  const result = await installJsonConfig('claude-desktop', { file: path.join(directory, 'absent', 'config.json'), dryRun: true });
  assert.equal(result.status, 'dry-run');
  assert.deepEqual(await readdir(directory), []);
  assert.deepEqual(result.entry.args, ['-y', RELEASE_SPEC, 'serve']);
});

test('malformed JSON and non-object mcpServers are not replaced', async t => {
  const { directory, file } = await fixture(t);
  for (const original of ['', '{ malformed', '[]', 'null', '{"mcpServers":[]}']) {
    await writeFile(file, original);
    await assert.rejects(installJsonConfig('cursor', { file }), /JSON/);
    assert.equal(await readFile(file, 'utf8'), original);
    assert.deepEqual(await readdir(directory), ['mcp.json']);
  }
});

test('a different existing entry requires explicit replacement, with backup', async t => {
  const { file } = await fixture(t);
  const original = JSON.stringify({ mcpServers: { localcommander: { command: 'existing-server' }, keep: { url: 'https://example.com/mcp' } } });
  await writeFile(file, original);
  await assert.rejects(installJsonConfig('cursor', { file }), /different localcommander/);
  assert.equal(await readFile(file, 'utf8'), original);
  const result = await installJsonConfig('cursor', { file, replace: true });
  assert.equal(await readFile(result.backup, 'utf8'), original);
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')).mcpServers.keep, { url: 'https://example.com/mcp' });
});

test('UTF-8 BOM is accepted and prototype-shaped JSON keys remain plain data', async t => {
  const { file } = await fixture(t);
  await writeFile(file, '\uFEFF{"__proto__":{"polluted":true},"mcpServers":{"keep":{"args":[]}}}');
  await installJsonConfig('cursor', { file });
  const parsed = JSON.parse(await readFile(file, 'utf8'));
  assert.deepEqual(parsed.__proto__, { polluted: true });
  assert.equal({}.polluted, undefined);
  assert.deepEqual(parsed.mcpServers.keep, { args: [] });
});

test('an independently edited config is not overwritten during setup', async t => {
  const { file } = await fixture(t);
  await writeFile(file, '{}');
  const concurrent = '{"changedElsewhere":true}';
  await assert.rejects(installJsonConfig('cursor', { file, beforeCommit: () => writeFile(file, concurrent) }), /changed while setup/);
  assert.equal(await readFile(file, 'utf8'), concurrent);
});

test('an active setup lock prevents a second writer', async t => {
  const { file } = await fixture(t);
  await writeFile(`${file}.localcommander.lock`, 'test lock');
  await assert.rejects(installJsonConfig('cursor', { file }), /Another setup/);
  await assert.rejects(readFile(file), { code: 'ENOENT' });
});

test('symlinked config is refused without touching its target', async t => {
  const { file, directory } = await fixture(t);
  const target = path.join(directory, 'target.json');
  await writeFile(target, '{}');
  try { await symlink(target, file); }
  catch (error) { if (error.code === 'EPERM') { t.skip('This Windows environment cannot create symlinks.'); return; } throw error; }
  await assert.rejects(installJsonConfig('cursor', { file }), /symlink/);
  assert.equal(await readFile(target, 'utf8'), '{}');
});

test('config paths use the correct platform and environment conventions', () => {
  assert.equal(configPath('claude-desktop', { platform: 'win32', home: 'C:\\Users\\Tester', env: { APPDATA: 'D:\\Roaming' } }), 'D:\\Roaming\\Claude\\claude_desktop_config.json');
  assert.equal(configPath('claude-desktop', { platform: 'darwin', home: '/Users/tester', env: {} }), '/Users/tester/Library/Application Support/Claude/claude_desktop_config.json');
  assert.equal(configPath('claude-desktop', { platform: 'linux', home: '/home/tester', env: {} }), '/home/tester/.config/Claude/claude_desktop_config.json');
  assert.equal(configPath('claude-desktop', { platform: 'linux', home: '/home/tester', env: { XDG_CONFIG_HOME: '/custom' } }), '/custom/Claude/claude_desktop_config.json');
  assert.equal(configPath('cursor', { platform: 'win32', home: 'C:\\Users\\Tester', env: {} }), 'C:\\Users\\Tester\\.cursor\\mcp.json');
  assert.equal(configPath('codex', { platform: 'linux', home: '/home/tester', env: { CODEX_HOME: '/custom-codex' } }), '/custom-codex/config.toml');
  assert.deepEqual(clientEntry('claude-code'), { type: 'http', url: MCP_URL });
});
