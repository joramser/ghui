# Merge Queue tab

## Why

When a repository uses GitHub's merge queue, PRs waiting to merge sit in an ordered queue alongside teammates' PRs. `MY PRs` and `ASSIGNED` only show personal PRs and sort by recent activity, so there is no way in `ghui` to see the live merge queue order, who is ahead of you, which entries are running checks vs. blocked, or remove a PR from the queue.

## What we'd ship

- A third top-level workspace tab: **MERGE QUEUE** (`3`, `g q`, or `←`/`→`/`h`/`l`), with its live entry count in the tab strip.
- Full repository merge queues discovered automatically from repositories present in `MY PRs` and `ASSIGNED`, merged with any explicit `mergeQueueRepos` entries in `~/.config/ghui/config.json` (supporting `"owner/repo"` for the default branch and `"owner/repo@branch"` for a specific branch) or `GHUI_MERGE_QUEUE_REPOS`.
- Entries grouped by repository (and target branch when non-default) and ordered strictly by queue `position` (`1, 2, 3, …`), showing queue state icon (`✓` mergeable, `◐` awaiting checks, `○` queued, `◆` locked, `×` unmergeable), position, PR number, title, inline author (highlighting the signed-in user), state badge, and time in queue.
- Queue metadata in `DetailHeader` (position, target branch, state, enqueued age, estimated time to merge, enqueuer) — shown on queued PRs in any tab.
- Full standard PR workflows on queued PRs (split preview, expanded details, comments, diff, workflow runs, open in browser/editor, filter, refresh).
- A **Remove from merge queue** (`pull.dequeue`) command and `x` shortcut on queued PRs with a confirmation modal (`DequeueModal`) backed by GitHub's `dequeuePullRequest` GraphQL mutation.

## API / architecture mapping

- **Domain (`src/features/pullRequests/model/domain.ts`, `query.ts`)**: Add `"mergeQueue"` to `pullRequestQueueModes` / `itemListModes`, add `MergeQueueEntryState`, `PullRequestMergeQueueEntry`, and `MergeQueueTarget`, and attach optional `mergeQueue` metadata to `PullRequestItem`.
- **Config (`src/preferences/themeStore.ts`)**: Parse optional `mergeQueueRepos` from `config.json` (plus `GHUI_MERGE_QUEUE_REPOS` env var).
- **GitHub service (`src/services/github/githubSchemas.ts`, `githubNormalize.ts`, `GitHubService.ts`, `MockGitHubService.ts`)**:
  - Add optional `mergeQueueEntry` to `SUMMARY_FIELDS_FRAGMENT` so queued PRs in any tab carry queue metadata and reveal non-default queued branches.
  - Add `listMergeQueueEntries(targets)` querying `repository(owner, name) { defaultBranchRef { name } mergeQueue(branch) { entries(first: 100) { nodes { ... } } } }` with bounded concurrency, ignoring repos without a merge queue (`mergeQueue: null`) and isolating per-repo permission errors.
  - Add `dequeuePullRequest(repository, number, pullRequestId?)` invoking the `dequeuePullRequest` GraphQL mutation.
- **State & Cache (`src/features/pullRequests/atoms.ts`, `CacheService.ts`)**:
  - `pullRequestQueueFor` handles `mode === "mergeQueue"` through `loadItemQueue` (preserving cache-first startup and SQLite persistence), waiting for `authored`/`assigned` to resolve candidate repos on cold start and combining them with configured targets.
  - Preserve queue position ordering in `displayedPullRequestsAtom` and group by repository/branch via `groupMergeQueue`.
  - Refresh the `mergeQueue` atom after queueing via `useMergeFlow` or dequeuing via `DequeueModal`.
- **UI & Keymap (`src/app/workspace/tabs.ts`, `PullRequestList.tsx`, `DetailsPane.tsx`, `DequeueModal.tsx`, `listNav.ts`, `builtins.ts`)**:
  - Add `3` and `g q` bindings, `x` for dequeue when selected PR is queued, `Modal.Dequeue` confirmation modal, and footer hint when on the Merge Queue tab.

## Open questions

- Should the Merge Queue tab poll on a shorter idle interval than the standard focus-return/idle refresh while active? Start with the existing refresh lifecycle + manual `r`, revisit if live watching is needed.
- Should `enqueue` from the Merge Queue tab or jumping between a PR in `MY PRs` and its queue slot be added later? Defer to follow-up.

## Out of scope (for v1)

- Enqueueing a PR directly from the Merge Queue tab (already supported via the Merge modal on open PRs).
- Reordering or jump-to-front (`jump: true`) queue mutations.

## Status

Shipped on `main`.
