# LocalCommander MCP client

Connect **Claude Desktop, Claude Code, Cursor or Codex** to devices paired with [LocalCommander](https://localcommander.com.pl). This small, open-source client configures your AI application and provides an OAuth-enabled stdio bridge where one is needed.

[Polski](README.pl.md) · [Device setup](https://localcommander.com.pl/connect) · [Releases](https://github.com/Arcix3122/localcommander-mcp/releases) · [Issues](https://github.com/Arcix3122/localcommander-mcp/issues)

## Install and connect

You need **Node.js 22.12 or later**, a LocalCommander account, and an installed, paired device that is online. The client does not install the desktop agent or make an unpaired machine accessible. Start device setup at [localcommander.com.pl/connect](https://localcommander.com.pl/connect).

Version **0.1.0** is distributed through the GitHub release. npm registry publication is pending; the short `npx localcommander@0.1.0` command is not yet the installation route. Run this versioned release directly:

```sh
npx -y https://github.com/Arcix3122/localcommander-mcp/releases/download/v0.1.0/localcommander-0.1.0.tgz setup
```

Choose the AI client when prompted, or specify it:

```sh
npx -y https://github.com/Arcix3122/localcommander-mcp/releases/download/v0.1.0/localcommander-0.1.0.tgz setup --client cursor
```

For a reusable command:

```sh
npm install -g https://github.com/Arcix3122/localcommander-mcp/releases/download/v0.1.0/localcommander-0.1.0.tgz
localcommander setup
localcommander doctor
```

After setup, sign in to **the same LocalCommander account** that owns the paired device. Ask your AI to list LocalCommander devices as a first check. A configuration saved successfully does not prove that the device is connected.

### Homebrew on macOS and Linux

The project's public Homebrew tap installs the client and its Node dependency:

```sh
brew install arcix3122/localcommander/localcommander
localcommander setup
```

The formula installs the versioned GitHub release with a checksummed dependency lockfile. Installation, CLI/configuration tests, strict online audit and style checks passed on macOS arm64 and Linux x86_64. See the [tap and verification record](https://github.com/Arcix3122/homebrew-localcommander). These checks do not include signing into your LocalCommander account or executing device tools.

### Pick a client

| Client | Setup command after installation | What setup does | Finish connection |
| --- | --- | --- | --- |
| Claude Desktop | `localcommander setup --client claude-desktop` | Merges a version-pinned stdio bridge into its JSON config | Quit/reopen Claude Desktop; sign in when the bridge opens the browser |
| Claude Code | `localcommander setup --client claude-code` | Runs the installed `claude mcp add` command at user scope | Open `/mcp` and authenticate |
| Cursor | `localcommander setup --client cursor` | Merges the native HTTPS MCP entry into `~/.cursor/mcp.json` | Enable the server and authenticate in MCP settings |
| Codex | `localcommander setup --client codex` | Runs the installed `codex mcp add` command | Complete its login, or run `codex mcp login localcommander` |

Claude Code and Codex must already be installed. Setup does not rewrite their whole configuration files. A different server already named `localcommander` is left for you to review.

The connector can run on Windows, macOS and Linux. Device capabilities come from the separately installed agent: Windows is the main desktop product; macOS and Linux have separate beta agents; Android is a separate prototype. A Linux connector does not add Windows-only UI tools to a Linux device. Check [device setup](https://localcommander.com.pl/connect) for current downloads and support.

## Preview or configure manually

```sh
localcommander setup --client cursor --dry-run
localcommander config --client claude-desktop
localcommander config --client codex
localcommander setup --client cursor --config /path/to/mcp.json
localcommander setup --client cursor --open
```

`--dry-run` does not create files, execute the client CLI or open a browser. `--config` is an explicit path for Claude Desktop or Cursor JSON. `--open` opens the official device-connection page after a successful setup.

JSON setup preserves unrelated settings and MCP servers, writes a private backup before changing an existing file and uses an atomic replacement. Malformed JSON, symlinked config files and conflicting entries are rejected. To replace only an existing JSON `localcommander` entry after reviewing it, use `--replace`. Native Claude Code/Codex entries are never replaced by this switch.

### Native HTTP connection

The hosted MCP endpoint is:

```text
https://localcommander-public.smartnajeminfo.workers.dev/mcp
```

**Claude Code:**

```sh
claude mcp add --transport http --scope user localcommander https://localcommander-public.smartnajeminfo.workers.dev/mcp
```

**Codex:**

```sh
codex mcp add localcommander --url https://localcommander-public.smartnajeminfo.workers.dev/mcp
codex mcp login localcommander
```

**Cursor** (`~/.cursor/mcp.json`, merge with existing settings):

```json
{
  "mcpServers": {
    "localcommander": {
      "url": "https://localcommander-public.smartnajeminfo.workers.dev/mcp"
    }
  }
}
```

These native HTTP configurations do not require this npm package to stay installed. OAuth, account limits and device permissions remain enforced by LocalCommander and your AI client.

## Stdio bridge

```sh
localcommander serve
```

Running `localcommander` without a subcommand has the same behavior. The bridge launches the pinned `mcp-remote` dependency with Node directly, without a shell. Standard output is reserved for MCP messages; diagnostics and the OAuth sign-in URL go to standard error. Exit status and termination signals are propagated.

OAuth is handled by `mcp-remote`, with a two-minute sign-in timeout. Tokens are stored in its local `~/.mcp-auth` cache, or the location set by `MCP_REMOTE_CONFIG_DIR`. Protect that folder as account credentials. This repository and its npm tarball contain no account tokens, desktop-agent source, gateway source, or customer data. The transport dependency is version-pinned; its transitive dependencies follow the lockfile for repository/Docker builds and normal npm resolution for package consumers.

## Diagnostics

```sh
localcommander doctor
localcommander doctor --json
```

Doctor checks the hosted gateway, OAuth discovery, PKCE S256 and the expected authentication challenge. It sends one **unauthenticated initialization request**; it does not register an OAuth client, sign in, call device tools, or inspect your files. A pass covers these checks only. Your account session, device pairing and actual tool execution require a separate test in your AI client.

If setup succeeds but no device appears:

1. Confirm the agent is running and the device is online in your LocalCommander account.
2. Confirm the AI client signed into that same account.
3. Restart Claude Desktop after editing its config, or refresh MCP settings in Cursor.
4. Check `node --version` and `npx --version` in the environment that launches your AI client.
5. Run doctor and share only its diagnostic output. Do not attach token caches or full client configs.

## Docker: remote connector only

The included image runs the stdio-to-HTTPS bridge. It connects to an already paired LocalCommander device; it does not gain access to the host desktop by running in a container.

```sh
docker pull ghcr.io/arcix3122/localcommander-mcp:0.1.0
docker volume create localcommander-mcp-auth
docker run --rm --init -i \
  -p 127.0.0.1:9696:9696 \
  -v localcommander-mcp-auth:/home/node/.mcp-auth \
  ghcr.io/arcix3122/localcommander-mcp:0.1.0
```

Use this `docker run` invocation as the MCP client's stdio command. Do not add `-t`: a pseudo-terminal can corrupt the protocol stream. On first sign-in, open the authorization URL from stderr in a browser **on the same machine as Docker**. The callback port is published only on host loopback. The container listens on `0.0.0.0` internally to make that published callback reachable. Keep the authentication volume between runs. This flow requires a host browser; it is not unattended server authentication.

The public [GHCR image](https://github.com/users/Arcix3122/packages/container/package/localcommander-mcp) is built from release `v0.1.0`. The [publishing run](https://github.com/Arcix3122/localcommander-mcp/actions/runs/46432964433) verified an authenticated pull by digest, version, non-root user, license and transport dependency. [Separate evidence](distribution/evidence/ghcr-0.1.0.json) confirms anonymous manifest access with the same digest.

The local build recipe remains available:

```sh
docker build -t localcommander-mcp:0.1.0 .
```

## Development and release

```sh
npm ci --ignore-scripts
npm run check
npm run verify:pack
npm pack
```

CI covers Node 22/24 on Windows, macOS and Linux. Tests use temporary config files and a local mock gateway; they do not change real client settings or invoke the hosted device tools. `verify:pack` checks an explicit distribution allowlist. Publishing to npm requires an authorized npm account; `prepublishOnly` runs checks before `npm publish`.

The MIT license covers this repository's client code. It does not change the license or terms of LocalCommander's hosted service or device agents.

### Integration references

- [Claude Code MCP configuration and OAuth](https://code.claude.com/docs/en/mcp)
- [MCP guide: Claude Desktop config locations and pinned packages](https://modelcontextprotocol.io/docs/develop/connect-local-servers)
- [Cursor MCP configuration and OAuth](https://cursor.com/docs/mcp)
- [Codex MCP configuration and login](https://developers.openai.com/codex/mcp/)
- [mcp-remote transport, cache and Docker callback options](https://github.com/punkpeye/mcp-remote)
