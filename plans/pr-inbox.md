# PR inbox

## Why
Make personal assignments and human feedback easy to scan across repositories.

## What we'd ship
Open on My PRs and keep Assigned visible alongside it, with direct assignments and review requests before team requests. Repository headings appear only in groups with multiple repositories. Open Repos through the command palette. Hide Issues from navigation. Group authored PRs by local creation day, then by repository with headings only for dates spanning multiple repositories. Show human feedback in rows and assignees and requested reviewers above author metadata.

## API / architecture mapping
Use two ordered GitHub searches with a cursor marking the team phase. Fetch people and comment metadata with PR summaries, persist it in SQLite, and derive groups before selection and scrolling.

## Open questions
Use a rolling week through day seven. Revisit if calendar weeks are preferred.

## Out of scope (for v1)
Removing issue storage or changing review submission.

## Status
In progress

## Two-tab navigation

Keep My PRs and Assigned as the only tabs. Preview the selected PR beside the list at 100 columns or wider and below it on smaller terminals. Reserve the bottom row for shortcuts, with notices and filter input in the header. Scroll the stacked preview as one pane so its metadata fits even on short screens. The command palette provides access to repositories, other queues, themes, and PR management. Keep secondary views identifiable in the existing header.

Use the same tabs for mouse and keyboard navigation. Keep the command registry independent from the visible tabs. Preserve selection and scroll offsets when opening and closing a PR.

Use Left and Right or `h` and `l` to switch tabs in list mode. Use `b` to go back in views and menus, and Escape while editing text.

Show both tab counts from the queue cache. Load the first page of the inactive tab in the current scope when its queue is missing from memory.

Keep the expanded Details PR header above the Comments and Checks views. Give the active view its own scrollable area below the PR metadata.

Pin a summary of up to eight checks below the side preview description. Show failed checks first and reduce the number of rows when terminal height is limited.
