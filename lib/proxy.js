import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { MCP_URL } from './constants.js';
import { exitStatus } from './process.js';

const require = createRequire(import.meta.url);

export function proxyArgs({ callbackPort, bindHost, host } = {}) {
  const args = [MCP_URL];
  if (callbackPort !== undefined) {
    if (!/^\d+$/.test(String(callbackPort)) || Number(callbackPort) < 1024 || Number(callbackPort) > 65535) {
      throw new Error('--callback-port must be an integer from 1024 through 65535.');
    }
    args.push(String(callbackPort));
  }
  args.push('--transport', 'http-only', '--auth-timeout', '120');
  if (host !== undefined) {
    if (!['localhost', '127.0.0.1', '::1'].includes(host)) throw new Error('--host must be a loopback host.');
    args.push('--host', host);
  }
  if (bindHost !== undefined) {
    if (!['127.0.0.1', '::1', '0.0.0.0'].includes(bindHost)) throw new Error('--bind-host must be 127.0.0.1, ::1 or 0.0.0.0.');
    if (bindHost === '0.0.0.0' && callbackPort === undefined) throw new Error('Set --callback-port when binding for Docker, and publish that port on host loopback only.');
    args.push('--bind-host', bindHost);
  }
  return args;
}

export function startProxy(options = {}, {
  spawnImpl = spawn, signalSource = process, execPath = process.execPath,
  proxyPath = require.resolve('mcp-remote/dist/proxy.js'), env = process.env
} = {}) {
  const args = [proxyPath, ...proxyArgs(options)];
  return new Promise((resolve, reject) => {
    const child = spawnImpl(execPath, args, { shell: false, stdio: 'inherit', env, windowsHide: true });
    const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'];
    const listeners = new Map(signals.map(signal => [signal, () => child.kill(signal)]));
    for (const [signal, listener] of listeners) signalSource.on(signal, listener);
    const cleanup = () => { for (const [signal, listener] of listeners) signalSource.removeListener(signal, listener); };
    child.once('error', error => { cleanup(); reject(error); });
    child.once('close', (code, signal) => { cleanup(); resolve(exitStatus(code, signal)); });
  });
}
