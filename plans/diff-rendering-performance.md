# Diff Rendering And Highlighting

## Why

Mounting an OpenTUI diff renderable for every file made the full PR diff scale with patch size. ghui also estimated wrapped row heights separately from OpenTUI, so the file rail, comment anchors, and rendered lines could disagree.

## What

The full PR diff uses a shared row model for file chrome, hunk headers, code, and empty patches. Unified rows have separate old and new gutters. Split rows reserve a center divider and pad the shorter side of each change or wrapped line. Each visual row is one terminal row tall. Comment anchors cover the inclusive range of wrapped rows for each logical line.

The pane mounts the visible scrollbox rows plus 15 rows on either side. Spacer heights preserve the scroll range. File offsets in the model drive sticky headers and the docked file rail. Selection, comment ranges, and thread markers are rendered as row state.

## API / Architecture Mapping

- `src/features/pullRequests/diff/diff.ts` retains patch splitting, whitespace filtering, stats, and anchor navigation. It builds stacked files from the same model the pane renders.
- `diffModel.ts` parses hunks once per file object and measures grapheme widths with Bun. It expands tabs at four-column stops and computes wrapped slices, split padding, and anchor bounds.
- `PullRequestDiffPane.tsx` renders the viewport window. `DiffRowView.tsx` renders cell gutters, diff colors, and merged syntax and word-diff spans.
- `wordDiff.ts` pairs old and new lines in change-block order and uses bounded token matching. Low-similarity lines keep their base diff tint.
- `syntaxHighlight.ts` loads curated Shiki grammars on demand using its JavaScript regex engine. Named themes load their matching official Shiki theme on demand, while the system theme applies the live terminal palette to one registered theme. It highlights each hunk's old and new text independently. A bounded file cache keyed by patch, language, and theme generation reuses syntax spans across layout toggles. Very large patches and hunks containing very long lines retain the base diff colors.

## Open Questions

- Whether similarity-guided line pairing improves readability enough to justify the extra work in uneven change blocks.
- Whether to add hunk collapsing or inline comment composition in a future change.

## Status

Implemented for unified and split views. The full diff pane uses the custom virtualized renderer, and comment styling no longer depends on OpenTUI's internal diff renderables.
