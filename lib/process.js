import { spawn } from 'node:child_process';
import os from 'node:os';

export function exitStatus(code, signal) {
  return Number.isInteger(code) ? code : signal ? 128 + (os.constants.signals[signal] || 1) : 1;
}

// Only fixed executable names and fixed arguments are passed to this Windows adapter.
// It is needed because npm-installed Claude/Codex often expose .cmd shims.
export function invocation(command, args, { platform = process.platform, env = process.env } = {}) {
  if (platform !== 'win32') return { command, args };
  if (!['claude', 'codex'].includes(command)) throw new Error('Unsupported native CLI.');
  for (const arg of [command, ...args]) {
    if (!/^[A-Za-z0-9_./:=@-]+$/.test(arg)) throw new Error('Unsafe character in native CLI argument.');
  }
  return { command: env.ComSpec || 'cmd.exe', args: ['/d', '/s', '/c', [command, ...args].join(' ')] };
}

export function runNative(command, args, { capture = false, spawnImpl = spawn, platform, env = process.env } = {}) {
  const launch = invocation(command, args, { platform, env });
  return new Promise((resolve, reject) => {
    const child = spawnImpl(launch.command, launch.args, {
      shell: false, windowsHide: false, env,
      stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit'
    });
    let stdout = '', stderr = '', exceeded = false;
    if (capture) {
      const collect = kind => chunk => {
        if (kind === 'stdout') stdout += chunk.toString(); else stderr += chunk.toString();
        if (stdout.length + stderr.length > 1024 * 1024) { exceeded = true; child.kill(); }
      };
      child.stdout.on('data', collect('stdout'));
      child.stderr.on('data', collect('stderr'));
    }
    child.once('error', error => {
      if (error.code === 'ENOENT') reject(new Error(`${command} CLI was not found. Install it first, or run localcommander config --client ${command === 'claude' ? 'claude-code' : 'codex'} for manual instructions.`));
      else reject(error);
    });
    child.once('close', (code, signal) => {
      if (exceeded) reject(new Error(`${command} returned an unexpectedly large response. Configuration was not inspected.`));
      else resolve({ code: exitStatus(code, signal), stdout, stderr });
    });
  });
}
