import type { LoadStatus, PullRequestItem, SubmitPullRequestReviewInput } from "../../features/pullRequests/model/domain.js"
import type { StatusPaneContent } from "../../ui/statusPane.js"
import type { RetryProgress } from "../../item/retry.js"
import type { WorkspaceTab } from "./tabs.js"

export const reviewStatusAfterSubmit = {
	COMMENT: null,
	APPROVE: "approved",
	REQUEST_CHANGES: "changes",
} satisfies Record<SubmitPullRequestReviewInput["event"], PullRequestItem["reviewStatus"] | null>

export interface DetailPlaceholderInput {
	readonly status: LoadStatus
	readonly retryProgress: RetryProgress
	readonly loadingIndicator: string
	readonly visibleCount: number
	readonly filterText: string
	readonly activeTab?: WorkspaceTab
}

export const getDetailPlaceholderContent = ({ status, retryProgress, loadingIndicator, visibleCount, filterText, activeTab }: DetailPlaceholderInput): StatusPaneContent => {
	const isMergeQueue = activeTab === "mergeQueue"
	if (status === "loading") {
		return {
			title: `${loadingIndicator} ${isMergeQueue ? "Loading merge queue" : "Loading pull requests"}`,
			hint:
				retryProgress._tag === "Retrying" ? `Retry ${retryProgress.attempt}/${retryProgress.max}` : isMergeQueue ? "Checking repository merge queues" : "Fetching latest open PRs",
		}
	}
	if (status === "error") {
		return { title: isMergeQueue ? "Could not load merge queue" : "Could not load pull requests", hint: "Press r to retry" }
	}
	if (visibleCount === 0 && filterText.length > 0) {
		return { title: "No matching pull requests", hint: "Press b to clear the filter" }
	}
	if (visibleCount === 0) {
		return isMergeQueue
			? { title: "No pull requests in merge queue", hint: "Loads active repos and mergeQueueRepos in config.json" }
			: { title: "No open pull requests", hint: "Press r to refresh" }
	}
	return { title: "Select a pull request", hint: "Use up/down to move" }
}
