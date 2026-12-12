// Item domain — the shape PR queues use at the GitHub search seam.
//
// This module owns:
//   • The mode/input value types that describe what to fetch.
//   • The pure `searchQualifier` builder — the only place a GitHub search
//     string is assembled.
//   • The client-side `PullRequestQuery` value used by the UI and its
//     conversion to a service ListInput.
//   • The cache key derived from a query (stable across cursors).

export type ItemKind = "pullRequest"

export const itemListModes = ["authored", "assigned"] as const
export type ItemListMode = (typeof itemListModes)[number]

export interface ItemListInput<K extends ItemKind = ItemKind> {
	readonly kind: K
	readonly mode: ItemListMode
	readonly repository: null
	readonly cursor: string | null
	readonly pageSize: number
}

// One page of items returned by the service seam.
export interface ItemPage<T> {
	readonly items: readonly T[]
	readonly endCursor: string | null
	readonly hasNextPage: boolean
}

const modeQualifier = (mode: ItemListMode): string => {
	switch (mode) {
		case "authored":
			return "author:@me"
		case "assigned":
			return "assignee:@me"
	}
}

// Build the GitHub search-query string for a given list input.
//
// Always restricts to open PRs in non-archived repositories, sorted by most
// recently updated.
export const searchQualifier = (input: ItemListInput, assignmentPhase?: "direct" | "team"): string => {
	const peopleQualifier =
		assignmentPhase === "direct"
			? "(assignee:@me OR user-review-requested:@me)"
			: assignmentPhase === "team"
				? "review-requested:@me -user-review-requested:@me -assignee:@me"
				: modeQualifier(input.mode)
	return ["is:pr", peopleQualifier, "is:open", "archived:false", "sort:updated-desc"].join(" ")
}

// Client-side query value. `textFilter` is local fuzzy-match and never reaches
// the service seam.
export interface PullRequestQuery {
	readonly mode: ItemListMode
	readonly repository: null
	readonly textFilter: string
}

export type ItemQuery = PullRequestQuery

// Stable identifier for a query's *server-visible* shape. Two queries that
// differ only in `textFilter` share a cache key on purpose — typing in the
// filter input must not evict loaded pages.
export const itemQueryCacheKey = (kind: ItemKind, query: ItemQuery): string => `${kind}:${query.mode}:_`

export const pullRequestQueryToListInput = (query: PullRequestQuery, cursor: string | null, pageSize: number): ItemListInput<"pullRequest"> => ({
	kind: "pullRequest",
	mode: query.mode,
	repository: null,
	cursor,
	pageSize,
})
