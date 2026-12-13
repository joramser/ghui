# Project structure

## Why

Working on PR diffs currently means looking in `src/surfaces/` for the renderer that mounts the pane, `src/ui/` for the pane and its state, `src/hooks/` for loading and selection, and `src/keymap/` for shortcuts. Comments and workflow runs have a similar split. The root-level `pullRequest*.ts` modules sit beside the CLI entry points. Organize source by the workflow or system that owns it so each change has an obvious starting point.

## What we'd ship

```text
src/
  index.tsx             OpenTUI entry point
  standalone.ts         CLI entry point
  tuiSuspension.ts      Terminal lifecycle bridge shared with the editor opener
  opentui-jsx-runtime.d.ts
  app/                  Shell, workspace layout and navigation
    commands/           Registry, palette and command wiring
    keymap/             App bindings, contexts and OpenTUI adapter
  features/             User-facing workflows
    pullRequests/       PR surface, queue/list, selection and refresh
      model/            PR types, query/load model and merge rules
      detail/           Details pane and hydration
      diff/             Diff pane, rendering, state and navigation
      comments/         Comments pane, loading, editors and mutations
      runs/             Workflow runs pane, state and navigation
      merge/            Merge flow and modal
  item/                 Reusable pagination, cache-first loading and retry
  services/             GitHub CLI, SQLite, OS integration and runtime config
    github/             GitHub service, schemas, normalization and mock data
  preferences/          Stored theme, diff and editor preferences
  ui/                   Reusable terminal components and input/scroll helpers
packages/keymap/        Reusable keyboard dispatcher with its own tests
test/                   App tests grouped by the source area they cover
dev/                    Build, release and smoke scripts
bin/                    Executable launcher
plans/                  Design proposals and history
```

`src/features/` contains vertical slices of the app. Each slice owns the components, state, hooks and model specific to a user-facing area. The PR inbox is the first slice, with details, diff, comments, runs and merge as parts of that feature.

Horizontal code sits alongside `features/`. `app/` owns workspace chrome, the modal stack and view-mode orchestration. `item/` provides reusable loading and retry logic, `services/` provides infrastructure, `preferences/` owns settings, and `ui/` provides reusable terminal components and input handling. Keep the existing Bun workspace and root scripts. Small cross-cutting utilities such as `errors.ts` and `devLog.ts` can stay at the source root.

## API / architecture mapping

| Current code | Proposed home |
| --- | --- |
| `App.tsx`, `workspace/`, `workspaceSurfaces.ts`, `surfaces/Workspace*.tsx`, `ui/WorkspaceTabs.tsx`, `ui/FooterHints.tsx`, `ui/notice/` | `src/app/`, with the shell hooks for startup, navigation, modal stack, refs, paste routing and other orchestration |
| `commands.ts`, `commands/`, `ui/CommandPalette.tsx`, command wiring hooks | `src/app/commands/` |
| `keymap/`, `keyboard/opentuiAdapter.ts`, `ui/useTextInputDispatcher.ts`, app keymap wiring hooks | `src/app/keymap/`, including the dispatch that knows about tabs and active modals |
| `surfaces/PullRequestSurface.tsx`, `surfaces/pullRequest/`, `ui/PullRequestList.tsx`, `ui/pullRequests.ts`, `ui/pullRequests/`, PR refresh hooks and timing constants | `src/features/pullRequests/`, with detail hydration in `detail/` |
| `ui/filter/`, `ui/ActiveFilterBar.tsx`, `ui/listSelection/atoms.ts` | `src/features/pullRequests/` alongside list state. The shell reads it for navigation and footer hints. |
| `ui/DetailsPane.tsx`, `ui/detail/`, `ui/LabelChips.tsx`, `ui/SubjectMetaLine.tsx` | `src/features/pullRequests/detail/` |
| `domain.ts`, `pullRequestViews.ts`, `pullRequestLoad.ts`, `pullRequestCache.ts`, `mergeActions.ts`, PR-specific query and search definitions in `item.ts` | `src/features/pullRequests/model/` for data types and pure logic. SQLite persistence belongs to `CacheService`. |
| `ui/PullRequestDiffPane.tsx`, `ui/diff.ts`, `ui/diff/`, diff loader and navigation hooks, changed-files modal | `src/features/pullRequests/diff/`, with shared helpers assigned below |
| `ui/CommentsPane.tsx`, `ui/comments.tsx`, `ui/comments/`, `ui/commentEditor.ts`, comments loader and action hooks, comment/thread/delete and submit-review modals | `src/features/pullRequests/comments/`. Move the PR submission atom here when its callers move. |
| `ui/runs/`, `hooks/useRunsView.ts` | `src/features/pullRequests/runs/` |
| `ui/merge/`, merge modal, close/label/state modals, PR mutation and modal action hooks under `item/` | Merge code in `src/features/pullRequests/merge/`. Other PR-level actions and modals in `src/features/pullRequests/`. |
| `ItemPage<T>` in `item.ts`, `item/load.ts`, `item/queue.ts`, `item/retry.ts`, `hooks/useItemLoadMore.ts` | `src/item/` for page shape and reusable loading code. Put `ItemPage<T>` with the load types and move GitHub-specific retry policy with the PR queue. |
| `date.ts`, `recordCap.ts`, `ui/inlineSegments.ts`, `ui/diffStats.tsx` | Shared modules within `src/features/pullRequests/`. Their current consumers are PR workflows and their shell wiring. |
| `services/GitHubService.ts`, `githubSchemas.ts`, `githubNormalize.ts`, `MockGitHubService.ts`, mock fixtures | `src/services/github/`. The mock service and fixtures also power `dev:mock`. |
| `config.ts`, `observability.ts`, `services/githubRateLimit.ts` | `src/services/` with the runtime and command runner. Keep the browser-opening atom here. |
| `themeConfig.ts`, `themeStore.ts`, `ui/colors.ts`, `ui/theme/atoms.ts`, system theme helpers and `editorCommand.ts` | `src/preferences/`. The theme modal and its controller belong in `src/app/`. |
| `ui/LoadingLogo.tsx`, `ui/listSelection/SelectableRow.tsx`, scroll helpers and shared primitives | `src/ui/`. Give the loading logo its own `hint` prop type so bootstrap can load it independently of the details pane. |

### Dependencies to address with the moves

- **Shell and PR views.** Give `DiffFilePanelBundle` a home in `src/features/pullRequests/diff/` so `PullRequestSurface` and `WorkspaceContent` can both import it. Workflows can continue to use narrow shell contracts such as `viewModeAtom`, notice state, command handoffs, keymap context types and modal state types. Keep the modal union, stack and layout in `app/`. Import state directly from its module so the modal component exports stay out of workflow state imports. Move helpers from `modals/shared.tsx` with their owning workflows and let the shell compose the modal components. Use the existing PR queue modes for tab prefetch and keep the refresh timing constants with the PR refresh hooks.
- **Shared rendering.** Move `scrollTopForVisibleLine` to `ui/` for the palette and scroll hooks. Give `LoadingPane`, `StatusCard` and their title and hint props a shared `ui/` home. Keep PR-only helpers such as `pullRequestDiffKey`, `diffStatText`, conversation-path truncation and segment rendering in shared PR modules when details, diff and comments use them together.
- **Services and loading.** Keep the PR model usable without renderers or runtime atoms so the GitHub and SQLite adapters can import it. Keep retry progress and scheduling in `item/`, with the PR queue supplying the existing GitHub error policy. Keep rate-limit classification beside `CommandRunner`, which uses it for telemetry as well as the GitHub service using it for request handling.
- **Preferences and bootstrap.** Store the `DiffWhitespaceMode` schema with preferences so settings can load independently of the diff renderer. Keep theme atoms and colors together, and preserve the startup theme initialization before the app renders. Environment-based service limits and paths belong with the runtime.

## Migration order

1. Start with workflow runs under `src/features/pullRequests/runs/`. Move its pane, row helpers, atoms, hook and row tests. Update the shell, PR surface and command consumers to import from the new location. Keep the existing hook call site and shared view-mode atom while validating the file moves.
2. Resolve the shared dependencies as their code moves. Then move the PR model and app shell in separate batches, followed by the PR list and queue, details, diff, comments and merge. Keep the CLI and OpenTUI entry paths so the launcher, watch scripts and standalone build continue to resolve them. Update the live source links in `CONTEXT.md` as files move.
3. Group services, preferences and the remaining reusable UI. Check `dev/smoke.ts` if `CacheService` moves. Across all batches, group app tests under `test/app/`, `test/features/pullRequests/`, `test/item/`, `test/services/`, `test/preferences/` and `test/ui/` by ownership. Keep `test/isolatedProbe.ts` at the test root so subprocesses still resolve imports from the repository root. Update literal imports inside `Bun --eval` probes alongside ordinary imports.
4. Run `bun run format:check`, `bun run typecheck`, `bun run lint` and `bun run test` for each batch. Run `bun run smoke` and `bun run build:standalone` for batches that touch launch or release wiring.

## Open questions

- Should diff and comments bindings move next to their workflows once command registration has a clear per-workflow seam? Start with app keymap bindings together so existing contexts can move as a unit.
- Which PR modal actions can move next to a single workflow and which still need a small PR-level module? Decide when moving their callers.

## Out of scope

- Changes to inbox behavior, keyboard shortcuts, the CLI, SQLite schemas or release packaging.
- Decomposing `useAppShell` as part of file moves. See the [earlier app-shell plan](./app-shell-deepening.md) for the orchestration work.

## Status

Implemented. PR workflows live in `src/features/pullRequests/`, with app tests grouped by ownership under `test/`.
