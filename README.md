# ghui

A terminal inbox for your GitHub pull requests and review assignments. Personal fork of [Kit Langton’s ghui](https://github.com/kitlangton/ghui).

Requires an authenticated GitHub CLI (`gh auth login`).

## Install

Install via [mise](https://mise.jdx.dev/dev-tools/backends/github.html) on Apple Silicon Macs and on arm64 or x64 Linux:

```sh
mise use -g github:joramser/ghui@latest
ghui
```

Update with `mise upgrade github:joramser/ghui`. Every push to `main` publishes a new standalone release.

## Configuration

Preferences live in `config.json` under `GHUI_CONFIG_DIR` (default: platform config dir, e.g. `~/.config/ghui/config.json`). The SQLite cache defaults to `~/.cache/ghui/cache.sqlite` (override with `GHUI_CACHE_PATH`).

```json
{
	"theme": "system",
	"systemThemeAutoReload": false,
	"showScrollbars": false,
	"editorCommand": "tmux new-window -c {{repoPath}} 'gh pr checkout {{number}} && nvim -c \":DiffviewOpen {{baseRef}}...{{headRef}}\"'",
	"repoPaths": {
		"joramser/ghui": "~/code/ghui",
		"joramser/*": "~/code/repos/joramser/*",
		":owner/:repo": "~/src/github.com/:owner/:repo"
	}
}
```

- `repoPaths` matches in order: exact `owner/repo`, owner wildcard `owner/*`, then `:owner/:repo` (`~` expands to home).
- `editorCommand` supports `{{repo}}`, `{{owner}}`, `{{name}}`, `{{number}}`, `{{headRef}}`, `{{baseRef}}`, `{{author}}`, `{{url}}`, and `{{repoPath}}`. Falls back to `$VISUAL`/`$EDITOR` on `repoPath` when omitted.

### Environment variables

See [.env.example](.env.example) for defaults and tracing options (`GHUI_PR_FETCH_LIMIT`, `GHUI_PR_PAGE_SIZE`, `GHUI_COMMAND_TIMEOUT_MS`, `GHUI_RUN_FETCH_LIMIT`). Set `GHUI_DEBUG_LOG` to a log file path to enable debug logging.

## Development

Requires Bun 1.4.5:

```sh
bun install --frozen-lockfile
bun run start      # or ./bin/ghui (bun run dev for watch mode)
bun run dev:mock   # offline mode with mock fixtures
```

Checks and standalone build:

```sh
bun run format:check
bun run typecheck
bun run lint
bun run test
bun run smoke
bun run build:standalone
```

See [AGENTS.md](AGENTS.md) for development and release details.
