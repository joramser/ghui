# Maintaining a personal PR inbox

Assessment of `c92613c` in `joramser/ghui`. The recommendations assume one maintainer using Bun and GitHub CLI locally. Public distribution and regular upstream merges would change some decisions.

## Why

My PRs and Assigned already share the right list and preview. The larger maintenance cost sits behind that screen. Opening it can load issues, repository metadata, full conversations and diffs. Shipping it still assumes control of the upstream npm packages and Homebrew tap. Simplify those paths first. Leave the layout alone.

## What to keep

- Both tab counts, My PRs by default, date groups, direct before team requests, conditional repository headings, human feedback, and selection restored per queue.
- Split preview, assignees and checks, recent conversations, diff reading, browser links, filter, refresh, bottom shortcuts and keyboard navigation. Keep the palette for less common actions while its contents shrink.
- The GitHub CLI integration, two-phase pagination, URL deduplication, cache-first display, detail reuse by head SHA, and mock terminal tests. These handle real failure cases in a multi-repository inbox.
- Bun, TypeScript, React, OpenTUI and Effect for now. Replacing the runtime would touch fetching, cancellation, input and rendering all at once. The existing private keymap library has real consumers.
- MIT license and attribution, lockfile, upstream remote and a small CI job. Pull upstream fixes selectively if the product keeps diverging.

## What to change, in order

### 1. Make the fork safe to install and release

- [Publishing](../.github/workflows/publish.yml) runs on published releases or manual dispatch. It requests write and OIDC permissions, builds four targets, attempts npm publication and dispatches to `kitlangton/homebrew-tap`. [Package metadata](../package.json), [installation instructions](../README.md) and [funding](../.github/FUNDING.yml) still point upstream. The [Node launcher](../bin/ghui.js) implements upgrade by installing the package name at latest. That would send this fork's user back to upstream. Disable publishing before creating any fork release. Review sponsorship separately from attribution.
- Default to a private package and a local launcher with a distinct name, e.g. `ghui-inbox`, running [the Bun entry point](../src/standalone.ts) from an absolute path **without changing the caller's working directory**. Preserve help, version and current-repository detection. Update the version or include a Git revision so the fork can be identified. Remove upstream upgrade advice. If another machine needs a binary, keep one host build and its smoke test.
- For local use, retire platform npm packages, the Node shim, npm pack/install tests and tap automation together. [Package smoke](../dev/package-smoke.ts) hardcodes the upstream scope and also checks SQLite. Preserve the SQLite check and replace packaging tests with a local launcher check. Keep Nix only if it is a development environment you use.
- There are 15 pending release notes. Several describe intermediate iterations of this same inbox. For a private fork, use commit history and a short user-facing change log when useful. Amend [repository instructions](../AGENTS.md), CI, scripts and changeset policy together before retiring changesets. Preserve previous release history. The existing rules still apply until changed.
- Upstream and fork share default preferences and SQLite locations. If both are installed, use the existing `GHUI_CONFIG_DIR` and `GHUI_CACHE_PATH` overrides in the fork launcher before changing schemas. Keep old data intact.

### 2. Stop doing unrelated work on the inbox path

| Current behavior | Recommendation | Verification |
| --- | --- | --- |
| [App shell](../src/hooks/useAppShell.ts) mounts [the issue surface](../src/surfaces/issue/useIssueSurface.ts) and subscribes to [issue fetching](../src/ui/issues/atoms.ts) even though there is no Issues tab. [Inline links](../src/hooks/useLinkNavigation.ts) can still switch into it. | Resolve loaded PR references locally and open other links in GitHub. Then remove issue browsing, issue selection, queue synchronization, commands and mocks. Retire cache readers and rollups last. | No issue search on startup, refresh or tab switch. A linked issue opens the correct URL. PR comments still load. |
| [Startup tasks](../src/hooks/useStartupTasks.ts) read rollups and prewarm recent, favorite and detected repos. [Repo selection](../src/surfaces/repo/useRepoSurface.ts) can trigger another refresh even while hidden. | Load metadata only when browsing repos. If repository filtering is enough, replace the browser, favorites, recents and dashboard counts with one filter over PRs. | No repository-detail requests before opening Repos. Preserve full owner/repo identification across matching PR numbers. |
| [The loading hook](../src/hooks/useLoadingStatus.ts) loads comments on selection. [Opening comments](../src/hooks/useCommentsViewActions.ts) forces another load. [The service](../src/services/GitHubService.ts) paginates two streams. [Diff prefetch](../src/ui/diff/useDiffPrefetch.ts) starts after 250 ms on a row. | Keep feedback metadata in the list. Fetch full threads on demand, reuse in-flight work, and reserve forced reload for refresh. Load the diff on demand. Follow the [runs view](../src/hooks/useRunsView.ts), which already gates requests. | Record mock service calls on cold start, rapid navigation, first open and reopen. Preserve preview counts or explicitly distinguish conversation-only counts from all inline comments. |
| [The other tab](../src/ui/pullRequests/atoms.ts) fetches a first page for its count. [Active counts](../src/surfaces/pullRequest/usePullRequestSurface.ts) reflect filters while inactive counts use cached rows. | Keep both counts. Share in-flight requests across tab changes and define whether filtering changes both counts or only the visible list. Preserve the plus sign on partial pages. | Test fast switching before either request completes, an empty queue, cached duplicates and overlapping direct/team pages. |

**Important boundary.** GitHub's PR discussion uses the issue-comments endpoint. Keep that API even after removing Issues. [Feedback detection](../src/services/githubNormalize.ts) also considers written reviews, while the comments loader combines conversation and inline comments only. A written review can light the envelope without appearing under C. Add a review-body-only fixture and make that feedback readable. Preserve the unknown state when the latest 100 results are inconclusive. Measure payloads before reducing those limits.

### 3. Decide which features earn their maintenance cost

| Feature | Suggested default for this fork | What changes |
| --- | --- | --- |
| Mentioned and Review requested queues | Remove after checking shortcuts and saved preferences. | Assigned already includes review requests. Mentions outside assignments would require GitHub search. |
| Merge, close, draft, labels and review submission | Hand off to GitHub if this stays a viewer. | Removes confirmation dialogs, optimistic updates and write-side API tests. Retain the browser shortcut and review status. Keep merge-queue safeguards and tests as long as merge exists. |
| Comment editing, deleting, replies and inline drafting | Decide separately from reading comments. Keep replies if used. | Read-only mode can remove the editor, paste handling for drafts and submission flows. Keep thread ordering, file anchors and scrolling. |
| Workflow runs and logs | Keep pinned checks. Open failed runs in GitHub if local logs are rarely used. | Removes job and step navigation without losing first-glance failure status. |
| Themes, editor integration and observability | Keep the preferred theme plus a fallback. Retain editor launch only if used. Make tracing opt-in in development. | [Colors](../src/ui/colors.ts) also handles contrast and terminal palettes. Keep those helpers. [Tracing](../src/observability.ts) is already off by default in production. The dev script supplies a Motel port. |
| Diff rendering | Keep the reader initially. | A browser-only diff saves more code but loses an important review workflow. Remove write actions independently. |

### 4. Simplify the implementation after narrowing scope

- [The shell](../src/hooks/useAppShell.ts) is 1,296 lines. [Workspace tabs](../src/workspaceSurfaces.ts) and [surface availability](../src/workspace/atoms.ts) describe different things under similar names. Make the two queues explicit. Replace four independent fullscreen flags in [view state](../src/hooks/useViewModeState.ts) with a single mode once remaining views are settled. Keep selection and scroll state per queue. Avoid a new generic framework for a single list.
- Keep the shared pagination and cache invariants in [item loading](../src/item/load.ts). After issue removal, collapse adapters with only one caller where this simplifies the call site. Preserve migrations for existing databases. Avoid a destructive cache reset.
- First deletion candidates from a tracked-source reference scan include `IssuesPlaceholder`, `sortCommandsByScope`, `checkLabel`, the clipboard/browser/editor wrapper atoms in [system atoms](../src/services/systemAtoms.ts), and unused full-list service methods `listAllPullRequests` and `listAllIssues`. Check dynamic references and build entry points before deletion. Keep live browser, editor and clipboard implementations. Remove stale examples before deleting dependencies.
- Keep the keymap dispatcher. [The example port](../packages/keymap/examples/ghui-port.ts) has its own [tests](../packages/keymap/test/ghui-port.test.ts) and can drift from real shortcuts. Move useful behavior coverage to the actual app first. Consolidate the private workspace only if maintaining two package boundaries remains costly.

### 5. Make checks and documentation match the fork

- On this checkout the root suite ran 602 tests across 58 files, including all 11 keymap test files. The [CI job](../.github/workflows/ci.yml) then runs those 131 tests again. Run one explicit combined suite and assert both directories are discovered. Retain the keymap-only command for local use. Pin the Bun version in CI to make discovery reproducible.
- [Root TypeScript settings](../tsconfig.json) include source and dev files, omitting app tests. A temporary config including tests found **12 diagnostics in seven files**. Start with the missing Vitest import in `workspaceLayout.test.ts`, optional arguments in `scrolling.test.tsx` and `systemThemeReload.test.ts`, and SQL, branded-type and fixture mismatches in `cacheService`, `diffStacking`, `filterLabels` and `itemQueue` tests. Use Bun's existing test API. The private keymap project typechecked separately. Include it in CI and extend formatting/lint to its maintained sources.
- Replace machine-specific fixture paths in [scrolling](../test/scrolling.test.tsx) and [small-terminal tests](../test/smallTerminal.test.tsx) with an explicit no-fixture option. Keep mock data, real terminal-frame assertions and regression tests for scroll position, grouping and repeated switching.
- Rewrite the README around the local launcher and the two tabs. [The glossary](../CONTEXT.md) still describes a three-surface tab model. Mark superseded plans as historical in [the index](README.md), keeping the original design history. Retain only useful probes, documented configuration and maintenance commands.

## Open questions

- Is the fork local-only, or does it need downloadable binaries? Local use is the working assumption.
- Which GitHub writes, local logs and editor handoffs are part of daily use? Defer these removals until decided.
- Is frequent upstream synchronization important? If so, prefer small isolated commits and postpone sweeping file moves.

## Out of scope

No feature removal, release, migration, publishing or remote changes in this assessment. The runtime findings come from code paths and local tests. No live GitHub request counts or latency improvements were measured.

## Status

Assessment complete. Implementation has not started. Begin with fork identity and CI, then remove background work, then prune the features you choose to drop.
