import { pullRequestQueueLabels, pullRequestQueueModes, type PullRequestUserQueueMode } from "./domain.js"
import { type ItemListInput, itemQueryCacheKey, pullRequestQueryToListInput, type PullRequestQuery } from "./query.js"

export type PullRequestView = {
	readonly _tag: "Queue"
	readonly mode: PullRequestUserQueueMode
	readonly repository: null
}

export const initialPullRequestView = (): PullRequestView => ({ _tag: "Queue", mode: "authored", repository: null })

export const viewMode = (view: PullRequestView): PullRequestUserQueueMode => view.mode

export const viewToPullRequestQuery = (view: PullRequestView): PullRequestQuery => ({ mode: view.mode, repository: null, textFilter: "" })

export const viewToListInput = (view: PullRequestView, cursor: string | null, pageSize: number): ItemListInput<"pullRequest"> =>
	pullRequestQueryToListInput(viewToPullRequestQuery(view), cursor, pageSize)

export const viewCacheKey = (view: PullRequestView) => itemQueryCacheKey("pullRequest", viewToPullRequestQuery(view))

export const viewEquals = (left: PullRequestView, right: PullRequestView) => left.mode === right.mode

export const activePullRequestViews = (): readonly PullRequestView[] => pullRequestQueueModes.map((mode) => ({ _tag: "Queue" as const, mode, repository: null }))

export const nextView = (view: PullRequestView, views: readonly PullRequestView[], delta: 1 | -1) => {
	const index = Math.max(
		0,
		views.findIndex((candidate) => viewEquals(candidate, view)),
	)
	return views[(index + delta + views.length) % views.length]!
}

export const viewLabel = (view: PullRequestView) => pullRequestQueueLabels[view.mode]
