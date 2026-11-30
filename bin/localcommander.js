#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { createInterface } from 'node:readline/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { CLIENTS, CONNECT_URL, MCP_URL, SERVER_NAME, VERSION, clientEntry, nativeCommand } from '../lib/constants.js';
import { configPath, installJsonConfig } from '../lib/config.js';
import { installNative } from '../lib/native-setup.js';
import { doctor } from '../lib/doctor.js';
import { startProxy } from '../lib/proxy.js';

const HELP = `LocalCommander ${VERSION}
Connect your AI client to devices paired with LocalCommander.

Usage:
  localcommander                      Start the stdio MCP bridge
  localcommander serve                Start the stdio MCP bridge
  localcommander setup                Choose an AI client interactively
  localcommander setup --client <id>   Configure one AI client
  localcommander config --client <id> Print configuration without changes
  localcommander doctor [--json]      Check gateway and OAuth metadata
  localcommander --version

Client IDs: ${CLIENTS.join(', ')}

Setup options:
  --dry-run             Preview the change without writing or launching anything
  --config <path>       Custom JSON config for Claude Desktop or Cursor
  --replace             Replace an existing different JSON localcommander entry
  --open                Open the official device connection page after setup

Serve options:
  --callback-port <n>   Fixed OAuth callback port (1024-65535)
  --host <loopback>     Callback hostname (localhost, 127.0.0.1 or ::1)
  --bind-host <address> Callback listener (loopback, or 0.0.0.0 for Docker)

Requires a LocalCommander account and a paired, online device.
Setup configures the AI client; install/pair the device at ${CONNECT_URL}.
`;

function parse(command, args) {
  const available = {
    serve: { 'callback-port': { type: 'string' }, host: { type: 'string' }, 'bind-host': { type: 'string' } },
    setup: { client: { type: 'string' }, 'dry-run': { type: 'boolean' }, config: { type: 'string' }, replace: { type: 'boolean' }, open: { type: 'boolean' } },
    config: { client: { type: 'string' } },
    doctor: { json: { type: 'boolean' } }
  };
  if (!available[command]) throw new Error(`Unknown command: ${command}. Run localcommander --help.`);
  return parseArgs({ args, options: available[command], strict: true, allowPositionals: false }).values;
}

async function chooseClient() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error(`Choose a client explicitly in a non-interactive terminal: localcommander setup --client <${CLIENTS.join('|')}>.`);
  process.stdout.write(`Choose your AI client:\n${CLIENTS.map((client, i) => `  ${i + 1}. ${client}`).join('\n')}\n`);
  const readline = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const selected = (await readline.question('Client [1-4]: ')).trim();
    const client = /^\d+$/.test(selected) ? CLIENTS[Number(selected) - 1] : selected;
    if (!CLIENTS.includes(client)) throw new Error('No valid client selected. No changes were made.');
    return client;
  } finally { readline.close(); }
}

function printConfig(client) {
  if (['claude-code', 'codex'].includes(client)) {
    const { command, args } = nativeCommand(client);
    process.stdout.write(`${command} ${args.join(' ')}\n`);
    return;
  }
  process.stdout.write(`${JSON.stringify({ mcpServers: { [SERVER_NAME]: clientEntry(client) } }, null, 2)}\n`);
}

async function openConnectPage() {
  const [executable, args] = process.platform === 'win32'
    ? ['rundll32.exe', ['url.dll,FileProtocolHandler', CONNECT_URL]]
    : process.platform === 'darwin' ? ['open', [CONNECT_URL]] : ['xdg-open', [CONNECT_URL]];
  await new Promise((resolve, reject) => {
    const child = spawn(executable, args, { shell: false, stdio: 'ignore', detached: true });
    child.once('error', reject);
    child.once('spawn', () => { child.unref(); resolve(); });
  });
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv.includes('--help') || argv.includes('-h')) { process.stdout.write(HELP); return; }
  if (argv.length === 1 && ['--version', '-v'].includes(argv[0])) { process.stdout.write(`${VERSION}\n`); return; }
  const command = argv[0]?.startsWith('-') ? 'serve' : (argv.shift() || 'serve');
  const options = parse(command, argv);
  if (command === 'serve') {
    process.exitCode = await startProxy({ callbackPort: options['callback-port'], bindHost: options['bind-host'], host: options.host });
    return;
  }
  if (command === 'doctor') {
    const report = await doctor();
    process.stdout.write(options.json ? `${JSON.stringify(report, null, 2)}\n` : `${report.checks.map(check => `${check.ok ? 'PASS' : 'FAIL'}  ${check.name}: ${check.detail}`).join('\n')}\n\n${report.scope}\n`);
    process.exitCode = report.ok ? 0 : 1;
    return;
  }
  const client = options.client || (command === 'setup' ? await chooseClient() : undefined);
  if (!CLIENTS.includes(client)) throw new Error(`Pass --client with one of: ${CLIENTS.join(', ')}.`);
  if (command === 'config') { printConfig(client); return; }
  const isJson = ['claude-desktop', 'cursor'].includes(client);
  if (!isJson && (options.config || options.replace)) throw new Error('--config and --replace apply only to Claude Desktop and Cursor JSON configurations.');
  const result = isJson
    ? await installJsonConfig(client, { file: options.config ? path.resolve(options.config) : configPath(client), dryRun: options['dry-run'], replace: options.replace })
    : await installNative(client, { dryRun: options['dry-run'] });
  process.stdout.write(`${result.status === 'dry-run' ? 'Preview' : result.status === 'unchanged' ? 'Already configured' : 'Configured'}: ${client}\n`);
  if (result.file) process.stdout.write(`Config: ${result.file}\n`);
  if (result.backup) process.stdout.write(`Backup: ${result.backup}\n`);
  if (options['dry-run']) { printConfig(client); return; }
  process.stdout.write(`\nUse the same LocalCommander account as your paired device.\nDevice installation and pairing: ${CONNECT_URL}\n`);
  if (client === 'claude-desktop') process.stdout.write('Quit and reopen Claude Desktop, then complete the browser sign-in when the MCP bridge starts.\n');
  if (client === 'cursor') process.stdout.write('Open Cursor MCP settings, enable localcommander and complete OAuth sign-in.\n');
  if (client === 'claude-code') process.stdout.write('In Claude Code, open /mcp and authenticate localcommander.\n');
  if (client === 'codex') process.stdout.write('If sign-in was not completed, run: codex mcp login localcommander\n');
  process.stdout.write('First check: ask the AI to list your LocalCommander devices. A saved config alone does not verify device access.\n');
  if (options.open) {
    try { await openConnectPage(); }
    catch { process.stderr.write(`Could not open a browser automatically. Open ${CONNECT_URL} yourself.\n`); }
  }
}

main().catch(error => {
  process.stderr.write(`LocalCommander: ${error.message}\n`);
  process.exitCode = 1;
});
