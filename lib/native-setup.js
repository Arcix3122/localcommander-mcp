import { configPath, parseConfig, readConfigSnapshot, saveBackup } from './config.js';
import { MCP_URL, nativeCommand, SERVER_NAME } from './constants.js';
import { runNative } from './process.js';

export async function installNative(client, { dryRun = false, run = runNative, env = process.env, home, platform } = {}) {
  const launch = nativeCommand(client);
  if (dryRun) return { status: 'dry-run', ...launch, backup: null };
  const file = configPath(client, { env, home, platform });
  const snapshot = await readConfigSnapshot(file);
  if (client === 'claude-code') {
    const data = snapshot.exists ? parseConfig(snapshot.bytes, file) : {};
    const entry = data.mcpServers?.[SERVER_NAME];
    if (entry) {
      if (entry.type === 'http' && entry.url === MCP_URL) return { status: 'unchanged', ...launch, backup: null };
      throw new Error('Claude Code already has a different user-scope localcommander server. Review it with claude mcp get localcommander; this setup does not replace native CLI entries.');
    }
  } else {
    const current = await run('codex', ['mcp', 'get', SERVER_NAME, '--json'], { capture: true, env, platform });
    if (current.code === 0) {
      let entry;
      try { entry = JSON.parse(current.stdout); }
      catch { throw new Error('Codex returned an unrecognized configuration. No configuration was changed.'); }
      if ((entry.transport?.url ?? entry.url) === MCP_URL) return { status: 'unchanged', ...launch, backup: null };
      throw new Error('Codex already has a different localcommander server. Review it with codex mcp get localcommander; this setup does not replace native CLI entries.');
    }
    if (!/No MCP server named ['"]localcommander['"]/i.test(`${current.stdout}\n${current.stderr}`)) {
      throw new Error(`Could not check Codex configuration (exit ${current.code}). Run codex mcp get localcommander --json to diagnose it. No configuration was changed.`);
    }
  }
  const backup = await saveBackup(file, snapshot);
  const result = await run(launch.command, launch.args, { env, platform });
  if (result.code !== 0) {
    throw new Error(`${launch.command} setup exited with code ${result.code}.${backup ? ` A backup is available at ${backup}.` : ''} Check the CLI output; setup has not been reported as successful.`);
  }
  if (client === 'claude-code') {
    const saved = await readConfigSnapshot(file);
    const entry = saved.exists ? parseConfig(saved.bytes, file).mcpServers?.[SERVER_NAME] : null;
    if (entry?.type !== 'http' || entry?.url !== MCP_URL) {
      throw new Error('Claude Code exited successfully, but the expected user-scope entry was not saved. Inspect the CLI output; setup has not been reported as successful.');
    }
  } else {
    const saved = await run('codex', ['mcp', 'get', SERVER_NAME, '--json'], { capture: true, env, platform });
    let entry;
    try { entry = saved.code === 0 ? JSON.parse(saved.stdout) : null; } catch { entry = null; }
    if ((entry?.transport?.url ?? entry?.url) !== MCP_URL) {
      throw new Error('Codex exited successfully, but the expected entry could not be read back. Inspect the CLI output; setup has not been reported as successful.');
    }
  }
  return { status: 'installed', ...launch, backup };
}
