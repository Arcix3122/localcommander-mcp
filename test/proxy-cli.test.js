import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startProxy, proxyArgs } from '../lib/proxy.js';
import { MCP_URL } from '../lib/constants.js';

const cli = fileURLToPath(new URL('../bin/localcommander.js', import.meta.url));

async function childResult(args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'], ...options });
    let stdout = '', stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.once('error', reject);
    child.once('close', code => resolve({ code, stdout, stderr }));
  });
}

test('proxy launches pinned dependency through Node without a shell and propagates exit', async () => {
  const signals = new EventEmitter();
  const child = new EventEmitter();
  child.kill = () => true;
  let invocation;
  const promise = startProxy({}, { proxyPath: '/fixture/proxy.js', execPath: '/fixture/node', signalSource: signals, spawnImpl: (command, args, options) => {
    invocation = { command, args, options };
    return child;
  } });
  assert.equal(invocation.command, '/fixture/node');
  assert.deepEqual(invocation.args, ['/fixture/proxy.js', MCP_URL, '--transport', 'http-only', '--auth-timeout', '120']);
  assert.equal(invocation.options.shell, false);
  assert.equal(invocation.options.stdio, 'inherit');
  child.emit('close', 7, null);
  assert.equal(await promise, 7);
  assert.equal(signals.listenerCount('SIGTERM'), 0);
});

test('proxy forwards termination and cleans up handlers', async () => {
  const signals = new EventEmitter(), child = new EventEmitter(), received = [];
  child.kill = signal => { received.push(signal); return true; };
  const promise = startProxy({}, { proxyPath: '/fixture/proxy.js', signalSource: signals, spawnImpl: () => child });
  signals.emit('SIGTERM');
  assert.deepEqual(received, ['SIGTERM']);
  child.emit('close', null, 'SIGTERM');
  assert.equal(await promise, 143);
  assert.equal(signals.eventNames().length, 0);
});

test('proxy startup errors reject and leave no handlers behind', async () => {
  const signals = new EventEmitter(), child = new EventEmitter();
  child.kill = () => true;
  const promise = startProxy({}, { proxyPath: '/fixture/proxy.js', signalSource: signals, spawnImpl: () => child });
  child.emit('error', new Error('fixture spawn failure'));
  await assert.rejects(promise, /fixture spawn failure/);
  assert.equal(signals.eventNames().length, 0);
});

test('callback inputs reject command-like text and public callback hosts', () => {
  for (const callbackPort of ['1', '65536', '9696;echo', '1e4', '-1', '9696.5']) assert.throws(() => proxyArgs({ callbackPort }), /callback-port/);
  assert.throws(() => proxyArgs({ host: 'attacker.example' }), /loopback/);
  assert.throws(() => proxyArgs({ bindHost: '0.0.0.0' }), /callback-port/);
  assert.deepEqual(proxyArgs({ callbackPort: '9696', host: 'localhost', bindHost: '0.0.0.0' }).slice(-4), ['--host', 'localhost', '--bind-host', '0.0.0.0']);
});

test('real child stdout stays protocol-only, stderr stays separate, exit is preserved', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'localcommander-proxy-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const fixture = path.join(directory, 'transport.mjs');
  await writeFile(fixture, 'process.stdout.write(JSON.stringify({jsonrpc:"2.0",id:1,result:{ok:true}})+"\\n");process.stderr.write("fixture diagnostic\\n");process.exitCode=7;');
  const module = new URL('../lib/proxy.js', import.meta.url).href;
  const code = `import { startProxy } from ${JSON.stringify(module)}; process.exitCode=await startProxy({}, {proxyPath:${JSON.stringify(fixture)}});`;
  const result = await childResult(['--input-type=module', '-e', code]);
  assert.equal(result.code, 7);
  assert.equal(result.stdout, '{"jsonrpc":"2.0","id":1,"result":{"ok":true}}\n');
  assert.equal(result.stderr, 'fixture diagnostic\n');
});

test('CLI reports usage errors only on stderr and does not start OAuth', async () => {
  for (const args of [['serve', '--callback-port', '1'], ['serve', '--unknown'], ['nonsense'], ['setup', '--client', 'missing']]) {
    const result = await childResult([cli, ...args]);
    assert.equal(result.code, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /^LocalCommander:/);
  }
});

test('non-interactive setup requires a client instead of silently guessing', async () => {
  const result = await childResult([cli, 'setup']);
  assert.equal(result.code, 1);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /Choose a client explicitly/);
});

test('CLI dry-run with an explicit path does not write or open anything', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'localcommander-cli-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const result = await childResult([cli, 'setup', '--client', 'cursor', '--dry-run', '--open', '--config', path.join(directory, 'nested', 'mcp.json')]);
  assert.equal(result.code, 0);
  assert.match(result.stdout, /Preview: cursor/);
  assert.deepEqual(await readdir(directory), []);
});
