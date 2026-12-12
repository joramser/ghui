# Repository Notes

## Development

- Use Bun 1.4.5 and `bun install --frozen-lockfile`. Launch with `bun run start`, or use `bun run dev:mock` without GitHub access.
- Before committing or pushing, run `bun run format:check`, `bun run typecheck`, `bun run lint` and `bun run test`. Use `bun run format` to correct formatting.
- The combined suite covers the app and keymap. Use `bun run test:keymap` for focused work.

## Releases

- This fork distributes standalone executables via GitHub Releases and mise. The package is private. Record user-facing changes in commit history and summarize them in CHANGELOG.md for each release.
- For an authorized release, bump package.json, update CHANGELOG.md and run the checks above plus `bun run build:standalone` and `bun run smoke`. Commit, push main and push the matching `vX.Y.Z` tag to origin.
- [The release workflow](.github/workflows/release.yml) checks the tag and publishes archives and SHA-256 checksums for macOS and Linux on arm64 and x64. Verify the release and test `mise exec github:joramser/ghui@X.Y.Z -- ghui --version`.

## UI Conventions

- Modal dividers must connect to the side borders with junction characters (`├` / `┤`). When adding a horizontal divider inside a modal body, thread the divider's row index through `ModalFrame`'s `junctionRows` so the side bars render `├`/`┤` at that row instead of `│`. Inline `<Divider>`s without a corresponding junction row look detached and are wrong.

## Plans

Larger features and redesigns are captured in markdown under `plans/` before work starts. Each plan has Why / What / API mapping / Open questions / Status. When taking on something non-trivial, check `plans/` first; when sketching a future-direction idea, write a plan there rather than only mentioning it in chat or commits. See `plans/README.md` for the format and index.

## Future Work

- Add a conversation panel focus/expand flow for reading and navigating longer PR conversations.
- Consider click-drag support in diffs to select a comment range.
- See `plans/` for tracked feature plans (e.g. queued PR reviews).
