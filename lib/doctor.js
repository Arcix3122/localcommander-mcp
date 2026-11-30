import { GATEWAY_ORIGIN, MCP_URL, VERSION } from './constants.js';

async function readJson(response) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Empty metadata response.');
  let size = 0;
  const chunks = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 128 * 1024) throw new Error('Metadata response exceeds 128 KiB.');
      chunks.push(Buffer.from(value));
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } finally { await reader.cancel().catch(() => {}); }
}

function sameOriginUrl(value, origin) {
  try {
    const url = new URL(value);
    return url.origin === origin && !url.username && !url.password && !url.hash;
  } catch { return false; }
}

export async function doctor({ origin = GATEWAY_ORIGIN, endpoint = MCP_URL, fetchImpl = fetch, timeoutMs = 10000 } = {}) {
  const checks = [];
  const add = (name, ok, detail) => checks.push({ name, ok, detail });
  const request = (url, init = {}) => fetchImpl(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
  try {
    const response = await request(`${origin}/.well-known/oauth-protected-resource`, { headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const resource = await readJson(response);
    const resourceMatches = sameOriginUrl(resource.resource, origin) && (resource.resource.replace(/\/$/, '') === origin || resource.resource === endpoint);
    const issuerAdvertised = Array.isArray(resource.authorization_servers) && resource.authorization_servers.includes(origin);
    add('OAuth resource discovery', resourceMatches && issuerAdvertised, resourceMatches && issuerAdvertised ? 'Gateway resource and issuer match.' : 'Resource or authorization server does not match the expected gateway.');
  } catch (error) { add('OAuth resource discovery', false, error.name === 'TimeoutError' ? 'Request timed out.' : `Unable to read gateway metadata (${error.message}).`); }
  try {
    const response = await request(`${origin}/.well-known/oauth-authorization-server`, { headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const metadata = await readJson(response);
    const endpointsMatch = metadata.issuer === origin && ['authorization_endpoint', 'token_endpoint', 'registration_endpoint'].every(key => sameOriginUrl(metadata[key], origin));
    add('OAuth authorization endpoints', endpointsMatch, endpointsMatch ? 'Sign-in, token and registration endpoints match the gateway.' : 'Missing or unexpected OAuth endpoints.');
    const pkce = metadata.code_challenge_methods_supported?.includes('S256') === true;
    add('PKCE', pkce, pkce ? 'S256 is advertised.' : 'S256 is not advertised.');
  } catch (error) { add('OAuth authorization endpoints', false, error.name === 'TimeoutError' ? 'Request timed out.' : `Unable to read authorization metadata (${error.message}).`); }
  try {
    // No credentials, registration, login or device tool calls. A 401 is the expected protected response.
    const response = await request(endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'localcommander-doctor', version: VERSION } } })
    });
    const challenge = response.headers.get('www-authenticate') || '';
    const metadataUrl = challenge.match(/resource_metadata="([^"]+)"/i)?.[1];
    const protectedResponse = response.status === 401 && /^Bearer\b/i.test(challenge) && sameOriginUrl(metadataUrl, origin);
    await response.body?.cancel();
    add('MCP authentication boundary', protectedResponse, protectedResponse ? 'MCP requires OAuth and advertises discovery metadata.' : `Unexpected unauthenticated response: HTTP ${response.status}.`);
  } catch (error) { add('MCP authentication boundary', false, error.name === 'TimeoutError' ? 'Request timed out.' : `Gateway request failed (${error.message}).`); }
  return { ok: checks.every(check => check.ok), endpoint, checks, scope: 'Gateway reachability and OAuth metadata only. This does not verify your account, paired device or tool execution.' };
}
