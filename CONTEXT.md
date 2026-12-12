# Inbox terminology

## Tabs and queues

**My PRs** (`authored`) and **Assigned** (`assigned`) are the two inbox tabs. Both use the pull request surface. The command palette also exposes Review requested, Mentioned and repository browsing. See [workspaceSurfaces.ts](src/workspaceSurfaces.ts).

A **view** selects a user queue or a repository listing. **Scope** limits the workspace to one repository or allows all repositories. A queue's cache key includes its scope. The tab count and the visible list share the first page. Filtering affects only the active count.

A **load** stores rows, the fetch time and pagination state for one view. [The queue loader](src/item/queue.ts) reads the cache before fetching. [Item loading](src/item/load.ts) handles pagination and duplicate URLs. An **item** is a PR or issue. A PR's head SHA also identifies its revision for details and diffs.

## Surfaces and view modes

A **surface** owns the state and actions for pull requests, repositories or issues. Repository metadata loads when browsing repositories. Issues have no inbox tab and issue searches stay idle in the inbox. PR discussion still uses GitHub’s issue comments API.

The **app shell** coordinates layout, shortcuts, navigation, preferences and modals. A single [view mode](src/workspace/viewMode.ts) selects the list with its preview, expanded details, comments, diff or workflow runs. Modal state is separate.

## Feedback

The envelope indicates discussion, inline feedback or a written review from another human. A question mark means the summary is inconclusive. The preview uses counts from the summary when complete. Opening Comments fetches discussion, inline threads and submitted review text. Threads are ordered by recent activity.
