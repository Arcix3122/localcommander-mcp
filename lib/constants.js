import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

export const VERSION = pkg.version;
export const SERVER_NAME = 'localcommander';
export const GATEWAY_ORIGIN = 'https://localcommander-public.smartnajeminfo.workers.dev';
export const MCP_URL = `${GATEWAY_ORIGIN}/mcp`;
export const CONNECT_URL = 'https://localcommander.com.pl/connect';
export const RELEASE_SPEC = `https://github.com/Arcix3122/localcommander-mcp/releases/download/v${VERSION}/localcommander-${VERSION}.tgz`;
export const CLIENTS = ['claude-desktop', 'claude-code', 'cursor', 'codex'];

export function clientEntry(client) {
  if (client === 'claude-desktop') {
    return { command: 'npx', args: ['-y', RELEASE_SPEC, 'serve'] };
  }
  if (client === 'cursor') return { url: MCP_URL };
  if (client === 'claude-code') return { type: 'http', url: MCP_URL };
  if (client === 'codex') return { url: MCP_URL };
  throw new Error(`Unknown client: ${client}. Choose ${CLIENTS.join(', ')}.`);
}

export function nativeCommand(client) {
  if (client === 'claude-code') {
    return { command: 'claude', args: ['mcp', 'add', '--transport', 'http', '--scope', 'user', SERVER_NAME, MCP_URL] };
  }
  if (client === 'codex') {
    return { command: 'codex', args: ['mcp', 'add', SERVER_NAME, '--url', MCP_URL] };
  }
  throw new Error(`Client ${client} does not use a native CLI installer.`);
}
