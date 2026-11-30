import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { installNative } from '../lib/native-setup.js';
import { MCP_URL } from '../lib/constants.js';
import { invocation } from '../lib/process.js';

async function fixture(t) {
  const home = await mkdtemp(path.join(os.tmpdir(), 'localcommander-native-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  return { home, env: {}, platform: process.platform };
}

test('native dry-run invokes no client process', async () => {
  const result = await installNative('codex', { dryRun: true, run: () => assert.fail('Must not run') });
  assert.equal(result.status, 'dry-run');
  assert.deepEqual(result.args, ['mcp', 'add', 'localcommander', '--url', MCP_URL]);
});

test('Claude Code setup backs up the full JSON and delegates its write', async t => {
  const settings = await fixture(t);
  const original = '{"mcpServers":{"other":{"command":"example"}},"theme":"dark"}';
  const file = path.join(settings.home, '.claude.json');
  await writeFile(file, original);
  const result = await installNative('claude-code', { ...settings, run: async (command, args) => {
    assert.equal(command, 'claude');
    assert.deepEqual(args, ['mcp', 'add', '--transport', 'http', '--scope', 'user', 'localcommander', MCP_URL]);
    // Simulate the official CLI preserving unrelated settings while adding the entry.
    const updated = JSON.parse(original);
    updated.mcpServers.localcommander = { type: 'http', url: MCP_URL };
    await writeFile(file, JSON.stringify(updated));
    return { code: 0 };
  } });
  assert.equal(result.status, 'installed');
  assert.equal(await readFile(result.backup, 'utf8'), original);
  const updated = JSON.parse(await readFile(file, 'utf8'));
  assert.equal(updated.theme, 'dark');
  assert.deepEqual(updated.mcpServers.other, { command: 'example' });
});

test('Claude Code refuses existing foreign entries and keeps matching ones', async t => {
  const settings = await fixture(t);
  const file = path.join(settings.home, '.claude.json');
  await writeFile(file, JSON.stringify({ mcpServers: { localcommander: { type: 'http', url: 'https://other.example/mcp' } } }));
  const run = () => assert.fail('Must not invoke a writer');
  await assert.rejects(installNative('claude-code', { ...settings, run }), /different user-scope/);
  await writeFile(file, JSON.stringify({ mcpServers: { localcommander: { type: 'http', url: MCP_URL } } }));
  assert.equal((await installNative('claude-code', { ...settings, run })).status, 'unchanged');
});

test('Codex uses get --json and never replaces an existing different server', async t => {
  const settings = await fixture(t);
  let calls = 0;
  const run = async (command, args, options) => {
    calls++;
    assert.equal(command, 'codex');
    assert.deepEqual(args, ['mcp', 'get', 'localcommander', '--json']);
    assert.equal(options.capture, true);
    return { code: 0, stdout: JSON.stringify({ transport: { type: 'streamable_http', url: 'https://other.example/mcp' } }) };
  };
  await assert.rejects(installNative('codex', { ...settings, run }), /different localcommander/);
  assert.equal(calls, 1);
});

test('Codex matching server is unchanged and no credentials are printed', async t => {
  const settings = await fixture(t);
  const result = await installNative('codex', { ...settings, run: async () => ({ code: 0, stdout: JSON.stringify({ transport: { url: MCP_URL }, secretFixture: 'test-only' }) }) });
  assert.equal(result.status, 'unchanged');
  assert.equal(JSON.stringify(result).includes('test-only'), false);
});

test('Codex missing server is added through CLI with a backup of existing TOML', async t => {
  const settings = await fixture(t);
  await mkdir(path.join(settings.home, '.codex'));
  const file = path.join(settings.home, '.codex', 'config.toml');
  const original = 'model = "existing-model"\n[mcp_servers.keep]\nurl = "https://example.com"\n';
  await writeFile(file, original);
  const calls = [];
  const result = await installNative('codex', { ...settings, run: async (command, args) => {
    calls.push(args);
    if (args[1] === 'get' && calls.length === 1) return { code: 1, stdout: '', stderr: "Error: No MCP server named 'localcommander' found." };
    return args[1] === 'get' ? { code: 0, stdout: JSON.stringify({ transport: { url: MCP_URL } }) } : { code: 0 };
  } });
  assert.equal(result.status, 'installed');
  assert.equal(await readFile(result.backup, 'utf8'), original);
  assert.equal(await readFile(file, 'utf8'), original);
  assert.deepEqual(calls[1], ['mcp', 'add', 'localcommander', '--url', MCP_URL]);
  assert.deepEqual(calls[2], ['mcp', 'get', 'localcommander', '--json']);
});

test('native setup treats preflight failures and writer exit codes as errors', async t => {
  const settings = await fixture(t);
  await assert.rejects(installNative('codex', { ...settings, run: async () => ({ code: 127, stdout: '', stderr: 'unavailable' }) }), /Could not check/);
  await assert.rejects(installNative('claude-code', { ...settings, run: async () => ({ code: 4 }) }), /exited with code 4/);
});

test('native setup does not claim success if a zero-exit CLI failed to save its entry', async t => {
  const settings = await fixture(t);
  await assert.rejects(installNative('claude-code', { ...settings, run: async () => ({ code: 0 }) }), /entry was not saved/);
  await assert.rejects(installNative('codex', { ...settings, run: async (command, args) => args[1] === 'get'
    ? { code: 1, stdout: '', stderr: "No MCP server named 'localcommander'" }
    : { code: 0 } }), /could not be read back/);
});

test('Windows npm shim handling accepts only the fixed safe CLI argument vocabulary', () => {
  const win = invocation('codex', ['mcp', 'add', 'localcommander', '--url', MCP_URL], { platform: 'win32', env: { ComSpec: 'C:\\Windows\\System32\\cmd.exe' } });
  assert.equal(win.command, 'C:\\Windows\\System32\\cmd.exe');
  assert.deepEqual(win.args.slice(0, 3), ['/d', '/s', '/c']);
  assert.equal(win.args[3], `codex mcp add localcommander --url ${MCP_URL}`);
  for (const bad of ['x&calc', 'x%PATH%', 'x|whoami', 'x\nwhoami', 'x"y']) {
    assert.throws(() => invocation('codex', [bad], { platform: 'win32', env: {} }), /Unsafe/);
  }
});
