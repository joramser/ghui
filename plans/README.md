# Plans

One markdown file per multi-commit feature or larger redesign. The aim is to capture *intent + design + open questions* before the work starts so a maintainer can pick it up cold.

## Format

Each plan should cover:

- **Why** — the user-facing problem or feature gap it addresses.
- **What we'd ship** — bullet-level description of the user-visible end state.
- **API / architecture mapping** — concrete endpoints, services, atoms, types.
- **Open questions** — design choices that aren't decided yet.
- **Out of scope (for v1)** — what we're explicitly *not* doing first time round.
- **Status** — `Not started` / `In progress` / `Shipped — see <commit/PR>`.

When a plan ships, leave the file in place and update the **Status** line so we can read the history.

## Current inbox

- [`pr-inbox.md`](./pr-inbox.md) — personal assignments, team reviews and feedback.
- [`initial-load-performance.md`](./initial-load-performance.md) — cache-first boot, parallel queue fetches, and deferred cold-cache / HTTP transport follow-ups.
- [`terminal-avatars.md`](./terminal-avatars.md) — inline Kitty/Sixel author avatars in PR headers and comments with identicon fallback and disk caching.
- [`merge-queue.md`](./merge-queue.md) — Merge Queue tab showing full queues across active and configured repositories with queue status and dequeue support.

## Earlier designs and implementation history

These plans record repository changes and upstream designs. The two inbox tabs supersede the repository home and surface tabs. Repository details, comments and diffs now load on demand. Older proposals may describe behavior that never shipped.

- [`project-structure.md`](./project-structure.md) — organize the application around the shell, PR workflows, and shared services.
- [`queued-reviews.md`](./queued-reviews.md) — pending diff-comment reviews and the submit/discard flow.
- [`edit-delete-comments.md`](./edit-delete-comments.md) — edit your own comments in place, delete with confirm.
- [`sqlite-cache.md`](./sqlite-cache.md) — persistent SQLite cache for queues, hydrated details, comments, and optional diffs.
- [`cache-v2.md`](./cache-v2.md) — audit-driven follow-up: diff cache, per-repo metadata persistence, `--cache-info` / `--cache-clear`.
- [`cache-v3.md`](./cache-v3.md) — issue queue cache, repo rollup query, repository-details prewarm.
- [`comments-pane-redesign.md`](./comments-pane-redesign.md) — living design doc exploring how the Comments pane should render. Multiple styles, fully specced, iterate freely.
- [`repo-workspace-home.md`](./repo-workspace-home.md) — repository-oriented shell with Pull Requests and Issues as first project surfaces.
- [`workspace-hub-and-filters.md`](./workspace-hub-and-filters.md) — escape hatch from repo scope, global/repo filters, and hub navigation mockups.
- [`surface-aware-loading.md`](./surface-aware-loading.md) — active-surface loading, progressive hydration, and local API telemetry.
- [`diff-rendering-performance.md`](./diff-rendering-performance.md) — semantic diff rows, viewport-windowed rendering, and syntax-plus-word-diff highlighting.
- [`app-tsx-decomposition.md`](./app-tsx-decomposition.md) — carve the 3,000-LOC App.tsx into a thin shell + per-surface modules + capability modules + a data-driven command registry.
- [`app-shell-deepening.md`](./app-shell-deepening.md) — follow-up: shrink the 1,400-LOC `useAppShell` God-hook into App-shell infrastructure + per-Surface shells, with commands reading atoms via registry.
- [`item-load-deepening.md`](./item-load-deepening.md) — consolidate the shared PR/Issue load, pagination, cache, and displayed-selection engine.
- [`open-in-editor.md`](./open-in-editor.md) — open a PR in a configurable editor command (nvim/diffview/octo, code, …) via `e`, with `repoPaths` mapping and TUI suspend/resume.
- [`pr-runs-view-mockups.md`](./pr-runs-view-mockups.md) — UI mock-ups for the per-PR GitHub Actions runs view.
- [`github-actions-runs.md`](./github-actions-runs.md) — per-PR workflow runs view (`a`): runs list → jobs/steps/log investigation, as a diff-view-peer PR view mode.
