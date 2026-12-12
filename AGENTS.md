# Repository Notes

## Development

- Use Bun 1.4.5 and `bun install --frozen-lockfile`. Launch with `bun run start`, or use `bun run dev:mock` without GitHub access.
- Before committing or pushing, run `bun run format:check`, `bun run typecheck`, `bun run lint` and `bun run test`. Use `bun run format` to correct formatting.
- The combined suite covers the app and keymap. Use `bun run test:keymap` for focused work.

## Releases

- This fork distributes standalone executables via GitHub Releases and mise. The package is private.
- Pushing to `main` automatically runs [the release workflow](.github/workflows/release.yml): it executes CI, computes a monotonic `v<major>.<minor>.<run_number>` version from `package.json`, builds and smoke-tests standalone archives for macOS and Linux on arm64 and x64, and publishes a GitHub Release with `checksums.txt`.
- No manual tagging or changelog ceremony is required for routine updates — verify `mise upgrade github:joramser/ghui` (or `mise exec github:joramser/ghui@latest -- ghui --version`) after a push to `main`. Bump `package.json` `major.minor` only when you intentionally want to advance the version prefix.

## UI Conventions

- Modal dividers must connect to the side borders with junction characters (`├` / `┤`). When adding a horizontal divider inside a modal body, thread the divider's row index through `ModalFrame`'s `junctionRows` so the side bars render `├`/`┤` at that row instead of `│`. Inline `<Divider>`s without a corresponding junction row look detached and are wrong.

## Plans

Larger features and redesigns are captured in markdown under `plans/` before work starts. Each plan has Why / What / API mapping / Open questions / Status. When taking on something non-trivial, check `plans/` first; when sketching a future-direction idea, write a plan there rather than only mentioning it in chat or commits. See `plans/README.md` for the format and index.

## Future Work

- Add a conversation panel focus/expand flow for reading and navigating longer PR conversations.
- Consider click-drag support in diffs to select a comment range.
- See `plans/` for tracked feature plans (e.g. queued PR reviews).
