import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { doctor } from '../lib/doctor.js';

async function mockGateway(t, overrides = {}) {
  const requests = [];
  let origin;
  const server = http.createServer(async (request, response) => {
    let body = '';
    for await (const chunk of request) body += chunk;
    requests.push({ path: request.url, method: request.method, headers: request.headers, body });
    response.setHeader('Content-Type', 'application/json');
    if (request.url === '/.well-known/oauth-protected-resource') {
      response.end(JSON.stringify(overrides.resource || { resource: origin, authorization_servers: [origin] }));
    } else if (request.url === '/.well-known/oauth-authorization-server') {
      if (overrides.metadataStatus) { response.statusCode = overrides.metadataStatus; response.end('{}'); return; }
      response.end(JSON.stringify(overrides.metadata || {
        issuer: origin, authorization_endpoint: `${origin}/oauth/authorize`, token_endpoint: `${origin}/oauth/token`,
        registration_endpoint: `${origin}/oauth/register`, code_challenge_methods_supported: ['S256']
      }));
    } else if (request.url === '/mcp') {
      response.statusCode = overrides.mcpStatus || 401;
      response.setHeader('WWW-Authenticate', overrides.challenge || `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource"`);
      response.end('{}');
    } else { response.statusCode = 404; response.end('{}'); }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = `http://127.0.0.1:${server.address().port}`;
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  return { origin, requests, endpoint: `${origin}/mcp` };
}

test('doctor verifies discovery and auth without login, registration or tools', async t => {
  const gateway = await mockGateway(t);
  const result = await doctor(gateway);
  assert.equal(result.ok, true);
  assert.equal(result.checks.length, 4);
  assert.deepEqual(gateway.requests.map(request => `${request.method} ${request.path}`), [
    'GET /.well-known/oauth-protected-resource', 'GET /.well-known/oauth-authorization-server', 'POST /mcp'
  ]);
  assert.equal(JSON.parse(gateway.requests[2].body).method, 'initialize');
  assert.ok(gateway.requests.every(request => request.headers.authorization === undefined));
  assert.match(result.scope, /does not verify your account/);
});

test('doctor does not count an unauthenticated success response as a protected server', async t => {
  const gateway = await mockGateway(t, { mcpStatus: 200 });
  const result = await doctor(gateway);
  assert.equal(result.ok, false);
  assert.match(result.checks.at(-1).detail, /HTTP 200/);
});

test('doctor rejects untrusted discovery URLs without following them', async t => {
  const gateway = await mockGateway(t, {
    resource: { resource: 'https://untrusted.example', authorization_servers: ['https://untrusted.example'] },
    challenge: 'Bearer resource_metadata="https://untrusted.example/meta"'
  });
  const result = await doctor(gateway);
  assert.equal(result.ok, false);
  assert.equal(result.checks[0].ok, false);
  assert.equal(result.checks.at(-1).ok, false);
  assert.equal(gateway.requests.length, 3);
});

test('metadata failures yield failed diagnostics instead of success claims', async t => {
  const gateway = await mockGateway(t, { metadataStatus: 503 });
  const result = await doctor(gateway);
  assert.equal(result.ok, false);
  assert.ok(result.checks.some(check => check.detail.includes('HTTP 503')));
});

test('redirects are disabled and large metadata is rejected', async () => {
  const requests = [];
  const result = await doctor({ fetchImpl: async (url, init) => {
    requests.push(init);
    return new Response('x'.repeat(128 * 1024 + 1), { status: 200 });
  } });
  assert.equal(result.ok, false);
  assert.equal(requests.length, 3);
  assert.ok(requests.every(init => init.redirect === 'error' && init.signal));
  assert.ok(result.checks.some(check => check.detail.includes('128 KiB')));
});
