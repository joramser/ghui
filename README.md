# ghui

A terminal inbox for your GitHub pull requests and review assignments. This is a personal fork of [Kit Langton’s ghui](https://github.com/kitlangton/ghui).

## Pull request inbox

ghui opens on **My PRs**. Use `←` / `→` or `h` / `l` to switch tabs. Use `1` for My PRs or `2` for Assigned. Select **Assigned** to see requests for you. Direct assignments and personal review requests come first, followed by requests for your teams. Repository headings appear only in groups with multiple repositories. Use `[` and `]` to jump between groups.

An ✉ beside a PR means another person left a conversation comment, a written review, or an inline comment. Your own comments and GitHub bots are excluded. A ? means the latest 100 comments or 100 reviews were inconclusive.

In the PR list, press `g m` for your own PRs and `g i` to return to Assigned. Your PRs are grouped by local opening date, then by repository. **This week** covers two through seven days ago.

Press `?` or `Ctrl+P` to search commands. Choose **Show REPOS** to browse repositories or **Open repository** to enter a name. The palette also contains the Review requested and Mentioned queues, theme settings, reviews, labels, draft status, merge options and closing a PR. Press `b` to leave a secondary view.

The split preview shows assignees and reviewers first, with checks pinned below the description. Press `c` to read the most recently active threads first. Replies stay with their parent. Reopening Comments shows cached threads immediately and checks GitHub for updates. Comments refresh every 30 seconds while open. Press `r` to refresh sooner.

Filtering changes the count on the active tab. The other tab shows its cached, unfiltered count. A trailing `+` means more results are available.

## Run from this checkout

Use Bun 1.4.5 and an authenticated GitHub CLI. Run `gh auth login` if needed.

```sh
bun install --frozen-lockfile
./bin/ghui
```

You can run the launcher by absolute path from another repository. It keeps the caller’s working directory. To try the interface offline, run `bun run dev:mock`. Set `GHUI_MOCK_FIXTURE_PATH=off` to use only generated fixtures.

## Install with mise

Use the [mise GitHub backend](https://mise.jdx.dev/dev-tools/backends/github.html) on macOS or Linux, on arm64 or x64. Every push to `main` automatically publishes a new standalone release. The standalone executable requires an authenticated GitHub CLI. Bun is only needed for development.

```sh
mise use -g github:joramser/ghui@latest
ghui --version
ghui
```

Update with `mise upgrade github:joramser/ghui`. If you also installed upstream ghui, check `which -a ghui` and `ghui --help`. The fork’s help names `joramser/ghui`.

## Development

Run `bun run start` or `bun run dev` for watch mode. Debug logging and tracing are opt-in. Set `GHUI_DEBUG_LOG` to a dedicated log file that can be truncated at startup. See [.env.example](.env.example) for tracing options.

```sh
bun run format:check
bun run typecheck
bun run lint
bun run test
bun run smoke
bun run build:standalone
```

The test command runs the app and keymap suites once. Use `bun run test:keymap` for just the dispatcher library. The build writes the host archive and SHA-256 checksum under `dist/release/`. To check the archive, run `bun run smoke -- darwin-arm64` with your host target. See [release instructions](AGENTS.md#releases) for how pushes to `main` publish releases.

## Configuration

- `GHUI_PR_FETCH_LIMIT`: max PRs fetched, defaults to `500`
- `GHUI_PR_PAGE_SIZE`: PRs per page, defaults to `50` and caps at `100`
- `GHUI_COMMAND_TIMEOUT_MS`: command timeout in milliseconds, defaults to `15000`
- `GHUI_RUN_FETCH_LIMIT`: max workflow runs fetched per PR, defaults to `20`

Example:

```bash
GHUI_PR_FETCH_LIMIT=100 ghui
```

You can also copy `.env.example` to `.env` and edit the values locally.

ghui stores UI preferences in `config.json` under `GHUI_CONFIG_DIR` when set,
otherwise under the platform config directory. On Linux this is normally
`~/.config/ghui/config.json`. The SQLite cache defaults to
`~/.cache/ghui/cache.sqlite`. Both respect XDG directories. Override the database file with `GHUI_CACHE_PATH`. The fork uses the same default paths as upstream ghui.

Example:

```json
{
	"theme": "system",
	"systemThemeAutoReload": true,
	"showScrollbars": false
}
```

`systemThemeAutoReload` defaults to `false`. Set it to `true` to let external
theme reload signals update the active system theme palette while ghui is
running.

Scrollable panes hide their scrollbar rails by default. Set `showScrollbars`
to `true` to display them while retaining the same keyboard and mouse scrolling
behavior.

### Open in editor

Press `e` on a pull request (in the list, detail, or diff view) to hand it off
to your editor. ghui suspends the TUI, runs your command attached to the
terminal, and resumes when it exits.

Configure this in `config.json`:

```json
{
	"editorCommand": "tmux new-window -c {{repoPath}} 'gh pr checkout {{number}} && nvim -c \":DiffviewOpen {{baseRef}}...{{headRef}}\"'",
	"repoPaths": {
		"joramser/ghui": "~/code/ghui",
		"joramser/*": "~/code/repos/joramser/*",
		":owner/:repo": "~/src/github.com/:owner/:repo"
	}
}
```

`repoPaths` maps a repository to a local clone, matched in order: an exact
`owner/repo` key, then an owner wildcard (`owner/*`, where `*` becomes the repo
name), then the generic `:owner/:repo` template. `~` expands to your home
directory.

`editorCommand` is a shell command template with these substitutions:

- `{{repo}}` — full `owner/repo`
- `{{owner}}`, `{{name}}`
- `{{number}}` — PR number
- `{{headRef}}` — PR head branch
- `{{baseRef}}` — base branch
- `{{author}}`
- `{{url}}`
- `{{repoPath}}` — resolved local path (requires a matching `repoPaths` entry)

If `editorCommand` is omitted, ghui falls back to `$VISUAL`/`$EDITOR` opening
the resolved `repoPath`. Some common recipes:

```jsonc
// diffview.nvim: checkout the branch and diff against base
"editorCommand": "tmux new-window -c {{repoPath}} 'gh pr checkout {{number}} && nvim -c \":DiffviewOpen {{baseRef}}...{{headRef}}\"'"

// octo.nvim: review via the GitHub API (no checkout)
"editorCommand": "tmux new-window -c {{repoPath}} 'nvim -c \":silent Octo pr edit {{number}}\"'"

// VS Code
"editorCommand": "code {{repoPath}}"
```

### Workflow runs

Press `a` on a pull request to open its **GitHub Actions runs** full-screen,
scoped to the PR's head commit:

- The runs list shows each workflow run with status, conclusion, duration, and age.
- `enter` drills into a run to see its jobs and steps; failing steps are easy to spot.
- `n` / `p` jump between failures, `enter` expands a step, `o` opens the run in your browser, `r` refreshes, and `b` walks back out.

Requires the GitHub CLI (`gh`) the same as the rest of ghui; nothing extra to configure.

## Keybindings

- `up` / `down`: move selection
- `k` / `j`: move selection
- `gg` / `G`: jump to first or last pull request
- `ctrl-u` / `ctrl-d`: page up or down
- `left` / `right` or `h` / `l`: cycle through tabs in list view
- `ctrl-p` / `cmd-k`: open the command palette
- `/`: filter
- `enter`: expand PR details or return to the split preview
- `b`: go back from a view or menu, or clear an applied filter
- `esc`: cancel or go back while entering text
- `r`: refresh
- `c`: open comments, written reviews and inline threads
- `d`: view stacked diff for all changed files
- `a`: view this PR's GitHub Actions runs (jobs, steps, and failing logs)
- `up` / `down` / `pageup` / `pagedown`: move comment target while viewing a diff
- `enter`: open a commented diff line, or start a comment on an uncommented line
- `v`: start or clear a multi-line diff comment range
- `n` / `p`: jump between diff comment threads
- `f`: open the changed-files navigator while viewing a diff
- `left` / `right`: choose the deleted or added side while in split diff comment mode
- `[` / `]`: switch files while viewing or commenting on a diff
- `o`: open PR in browser
- `e`: open PR in your editor (configurable; see `editorCommand` / `repoPaths`)
- `y`: copy PR metadata
- `q`: quit

Review submission:

- Press `Ctrl+P` and choose **Review pull request**.
- Use `j` / `k` or `up` / `down` to choose Comment, Approve, or Request changes.
- Press `enter` to move to the optional summary area.
- Press `enter` again to submit, or `shift-enter` to insert a newline.
- Press `esc` from the summary to return to action selection. Press `b` from action selection to cancel.
