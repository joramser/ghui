import type { PullRequestItem } from "./model/domain.js"

export interface UseItemMutationsInput {
	readonly pullRequests: readonly PullRequestItem[]
	readonly setPullRequestOverrides: (next: (prev: Readonly<Record<string, PullRequestItem>>) => Readonly<Record<string, PullRequestItem>>) => void
	readonly setRecentlyCompletedPullRequests: (
		next: Readonly<Record<string, PullRequestItem>> | ((prev: Readonly<Record<string, PullRequestItem>>) => Readonly<Record<string, PullRequestItem>>),
	) => void
}

export interface ItemMutations {
	readonly updatePullRequest: (url: string, transform: (pr: PullRequestItem) => PullRequestItem) => void
	readonly markPullRequestCompleted: (pullRequest: PullRequestItem, state: "closed" | "merged") => void
	readonly restoreOptimisticPullRequest: (pullRequest: PullRequestItem) => void
}

export const useItemMutations = ({ pullRequests, setPullRequestOverrides, setRecentlyCompletedPullRequests }: UseItemMutationsInput): ItemMutations => {
	const updatePullRequest = (url: string, transform: (pr: PullRequestItem) => PullRequestItem) => {
		const pullRequest = pullRequests.find((item) => item.url === url)
		if (!pullRequest) return
		setPullRequestOverrides((current) => ({ ...current, [url]: transform(pullRequest) }))
	}
	const markPullRequestCompleted = (pullRequest: PullRequestItem, state: "closed" | "merged") => {
		setRecentlyCompletedPullRequests((current) => ({
			...current,
			[pullRequest.url]: { ...pullRequest, state, autoMergeEnabled: false },
		}))
	}
	const restoreOptimisticPullRequest = (pullRequest: PullRequestItem) => {
		setRecentlyCompletedPullRequests((current) => {
			if (!(pullRequest.url in current)) return current
			const next = { ...current }
			delete next[pullRequest.url]
			return next
		})
		updatePullRequest(pullRequest.url, () => pullRequest)
	}
	return { updatePullRequest, markPullRequestCompleted, restoreOptimisticPullRequest }
}
