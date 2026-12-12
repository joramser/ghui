# Initial Load Performance

## Why

Opening ghui on a warm SQLite cache previously took ~840–880 ms before the PR list painted (and ~2.85 s on a cold cache). Most of that wait was avoidable:

1. `loadItemQueue` blocked local SQLite reads and first-page GraphQL fetches behind `gh api user` (~450–530 ms over HTTPS).
2. `index.tsx` waited for `createCliRenderer()` and a `setTimeout(0)` tick before importing `App.js`, while module evaluation ran synchronous `git` spawns (31 ms), `defaults read` (9 ms), and three separate reads of `config.json`.
3. `ASSIGNED` ran its `direct` and `team` GraphQL searches serially (~2.1–2.8 s total).

Even after shipping those fixes (warm cache now ~350–375 ms, `ASSIGNED` page 1 ~1.1–1.3 s), cold-cache startup still spends ~2.0 s waiting on GitHub's GraphQL search response and ~110–130 ms per spawned `gh` process.

## What we'd ship

### Shipped (pass 1)

- Cache-first local viewer lookup (`CacheService.readLastViewer`) and concurrent authentication + first-page fetch inside `loadItemQueue`.
- Concurrent `App.js` import during `createCliRenderer()`, single-read startup config (`loadStoredStartupConfig`), and conditional `detectSystemAppearance()`.
- Startup contention cleanup: gate `primeBaseline()` on `isAutoReloadEnabled()` and defer startup `pruneCache()`.
- Concurrent `direct` + `team` GraphQL searches on `ASSIGNED` page 1 with exact edge-cursor slicing.

### Deferred follow-ups (pass 2)

1. **Two-stage cold-cache load for `MY PRs`.** When SQLite has no cached snapshot for `authored`, run a slim `viewer { login pullRequests(states: OPEN, ...) }` query first (~1.0–1.2 s vs ~2.0 s full search) to paint PR rows immediately, then backfill `inbox` metadata (`✉` feedback marker, assignees, reviewers, comment counts) with the full query in the background. Warm-cache launches stay single-request.
2. **Direct HTTPS `fetch()` for GitHub GraphQL/REST reads.** Resolve a token once (`GH_TOKEN`/`GITHUB_TOKEN` or a single cached `gh auth token`, ~50 ms) and reuse HTTP/2 keep-alive via Bun's `fetch()` instead of spawning a `gh` process per read (~100–130 ms saved per request across list refreshes, tab prefetch, and detail hydration). Keep `gh` CLI as fallback for custom `GH_HOST`/enterprise setups and CLI-only mutations.

## API / architecture mapping

- **Pass 1 (shipped):**
  - `src/services/CacheService.ts` — `readLastViewer()` returns the latest non-`anonymous` viewer from `queue_snapshots`.
  - `src/item/queue.ts` — `loadItemQueue` publishes cached data via `readCachedViewer`, forks `getAuthenticatedUser` concurrently with `fetchFirstPage`, and interrupts the auth fiber on fetch failure.
  - `src/themeStore.ts`, `src/ui/theme/atoms.ts`, `src/ui/diff/atoms.ts` — `loadStoredStartupConfig` consolidates `config.json` reads.
  - `src/services/githubSchemas.ts`, `src/services/GitHubService.ts` — `SearchEdgesResponseSchema` + `pullRequestSummarySearchEdgesQuery` for concurrent `ASSIGNED` page 1.
- **Pass 2 (deferred):**
  - `src/services/githubSchemas.ts` — add a slim `viewerPullRequestsQuery` (omitting `assignees`, `reviewRequests`, `comments`, `reviews`; including `repository { isArchived }`).
  - `src/item/queue.ts` — optional cold-cache fast-page hook on `ItemQueueAdapter` invoked only when `readCached` returns `null`.
  - `src/services/GitHubService.ts` / `src/services/CommandRunner.ts` — add an Effect-backed token provider + `fetch` GraphQL transport behind `GitHubService` while retaining telemetry spans and rate-limit classification.

## Open questions

- Is the extra cold-start GraphQL request (two-stage load) worth the ~900 ms cold-start speedup when most sessions run on a warm SQLite cache?
- For `viewer.pullRequests`, how should we handle users with many open PRs in archived repositories since the `viewer` connection lacks a server-side `archived:false` filter?
- For direct `fetch()`, should we detect custom `GH_HOST` / enterprise configs up front and fall back to `gh` CLI automatically?

## Out of scope (for v1)

- Bypassing `CacheService` or parsing `~/.config/gh/hosts.yml` directly.
- Moving mutations (`merge`, `close`, `review`, `edit`, `label`) off `gh` CLI.
- Caching or altering tree-sitter / OpenTUI startup internals.

## Status

In progress. Pass 1 shipped on `main` (warm-cache PR list ~840–880 ms → ~348–375 ms; `ASSIGNED` page 1 ~2.1–2.8 s → ~1.1–1.3 s). Pass 2 (two-stage cold-cache slim query and direct `fetch()` transport) deferred for later.
