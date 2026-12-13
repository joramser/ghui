# Terminal Avatars

## Why

Pull request headers and multi-author comment threads are faster to scan when each author has a distinct visual anchor instead of uniform text handles. `@opentui/core` natively supports `<image>` rendering over Kitty graphics, Sixel, and Unicode half-blocks, making crisp inline avatars feasible on modern terminals (Ghostty, Kitty, WezTerm, iTerm2) without breaking text-only layouts.

## What we'd ship

- **`4×2` PR header avatar** beside the 2-row metadata block (`SubjectMetaLine` + branch / diff stats) in `DetailHeader`, keeping total header height and `SplitPane` junction rows unchanged.
- **`2×1` comment avatars** inline on each comment header in `CommentsPane`, keeping each header 1 row tall and preserving thread indentation and selection highlighting.
- **Real GitHub `avatarUrl`** fetched via GraphQL `avatarUrl(size: 64)` on PR authors and REST `user.avatar_url` on issue comments, review comments, and review bodies, persisted in SQLite `CacheService`.
- **Instant offline identicon fallback** (`48×48` deterministic symmetric RGBA identicon with rounded corners) used in `dev:mock`, for bots/`you`/`unknown`, and as a zero-flicker placeholder while remote PNGs load.
- **Persistent disk + in-memory image cache** under `~/.cache/ghui/avatars/` (unless cache is disabled) so repeated PR/comment views and restarts avoid re-fetching avatars.
- **Capability gating + persisted toggle**:
  - `avatarMode` (`"auto" | "off" | "blocks"`) persisted in `~/.config/ghui/config.json`, overridable via `GHUI_AVATARS`, and switchable at runtime from the command palette (`Toggle terminal avatars`).
  - `"auto"` renders avatars only when `resolveImageRenderProtocol` resolves to `"kitty"` or `"sixel"` (skipping `"blocks"` fallback where `2×1` cells are only `2×2` half-block pixels).

## API / architecture mapping

- `src/domain.ts`: add optional `authorAvatarUrl?: string` on `PullRequestItem`, `PullRequestReviewComment`, and `PullRequestComment`; define `AvatarMode`.
- `src/services/githubSchemas.ts` & `src/services/githubNormalize.ts`: request `avatarUrl(size: 64)` in `SUMMARY_FIELDS_FRAGMENT` (`RawAuthorSchema`), parse optional `user.avatar_url` in `PullRequestCommentSchema`, and thread `authorAvatarUrl` through normalization.
- `src/services/CacheService.ts`: persist optional `authorAvatarUrl` in `CachedPullRequestItemSchema`.
- `src/config.ts`: resolve `avatarCacheDir` alongside `cachePath` (honoring `GHUI_CACHE_PATH=off`).
- `src/themeStore.ts`, `src/ui/theme/atoms.ts`, `src/commands/builtins.ts`: load/save `avatarMode`, expose `avatarModeAtom`, and register `ui.toggle-avatars`.
- `src/ui/avatars.tsx`: capability listener, `createIdenticonPixels`, disk-backed + `ResourceContext`-scoped `NativeImage` cache, `useAvatarSupport`, and `AvatarImage`.

## Open questions

- Whether `PullRequestList` rows should later add `2×1` avatars once the PR list uses viewport windowing (avoiding 200+ simultaneous Kitty image placements).
- Whether comment body indent (`COMMENT_BODY_INDENT`) should stay 2 spaces or widen to align under the `2×1` avatar + author name.

## Out of scope (for v1)

- `2×1` avatars on every `PullRequestList` row.
- Rendering arbitrary markdown images (`![alt](url)`) inside PR descriptions and comments.
- Fetching private/authenticated GitHub `user-attachments` assets.

## Status

Implemented on branch `prototype/terminal-avatars`.
