# LocalCommander MCP Registry distribution

## Published endpoint

- Registry name: `io.github.Arcix3122/localcommander`
- Metadata version: `0.1.0`
- Transport: Streamable HTTP
- Endpoint: `https://localcommander-public.smartnajeminfo.workers.dev/mcp`
- Website: <https://localcommander.com.pl>
- Installation: <https://localcommander.com.pl/install>
- Authentication: LocalCommander OAuth; a LocalCommander account and paired desktop agent are required.

This is a remote-only registry entry. The npm package is not listed until it has
actually been published and verified. The registry metadata version is not the
Windows installer version.

Public readback:

<https://registry.modelcontextprotocol.io/v0.1/servers/io.github.Arcix3122%2Flocalcommander/versions/0.1.0>

`publication.json` records the successful publish and subsequent public readback.
No private credentials, account data, or device tool results are included.

## Release procedure

1. Confirm the production MCP endpoint and OAuth discovery documents are healthy.
2. Keep the namespace unchanged and update `server.json` for a verified release.
3. Run `mcp-publisher validate ./server.json`.
4. Authenticate using the authorized publisher's existing GitHub account, or the
   official interactive `mcp-publisher login github` flow.
5. Run `mcp-publisher publish ./server.json`.
6. Read back the exact version from the public registry API and confirm `active`.

The initial publication used the official `modelcontextprotocol/registry`
`mcp-publisher` release `v1.8.21`. The Windows amd64 archive SHA-256 was checked
against both the release asset digest and the release checksums file:

```text
3603f3fa94d7abec7ae6d041e5502308ea4d62159979f61cde30ad7e168f223e
```

Download future publisher releases only from the official repository and verify
their own checksums; do not reuse this checksum for another release.

## Additional catalogs

### Glama

Glama imported the entry from the official MCP Registry. No duplicate manual
submission was made. A follow-up check on 2026-11-30 confirmed that the search
results link to a public LocalCommander connector page. The page returned HTTP
200 and contained the expected registry name and hosted MCP endpoint.

- Published listing: <https://glama.ai/mcp/connectors/io.github.Arcix3122/localcommander>
- Readback evidence: `publication.json` → `glamaImportConfirmed`

This confirms directory visibility, not a Glama interoperability certification
or an authenticated device test.

- Query: <https://glama.ai/mcp/connectors?query=localcommander>
- Official submission and ownership documentation: <https://glama.ai/mcp/faq>

If a manual listing is later needed, use the hosted endpoint form with:

- Name: `LocalCommander`
- Description: the verified description in `server.json`
- Server URL: the `remotes[0].url` value in `server.json`
- Authentication: OAuth

These are form values, not an undocumented API request format. Claim an imported
listing before editing it. Never supply the owner's production account for a
third-party health check.

### Smithery

The current public directory did not contain LocalCommander at the time of
verification. Smithery's proxy, accounts, API keys, CLI, and SDKs were retired on
2026-10-31; the public directory remains. Do not use legacy Smithery deployment
instructions or proxy URLs.

- Current directory: <https://www.smithery.ai/servers>
- Official transition notice: <https://www.smithery.ai/future>

## Verification scope

The publication check confirmed the MCP endpoint returns the expected OAuth
challenge when unauthenticated; protected-resource and authorization-server
metadata both return HTTP 200 and advertise PKCE S256. This check did not log in
to a LocalCommander account, execute device operations, or certify client-by-
client interoperability. Those checks belong in the client integration tests.
