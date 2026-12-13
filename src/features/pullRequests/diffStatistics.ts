import type { PullRequestItem } from "./model/domain.js"

export interface DiffFileStats {
	readonly additions: number
	readonly deletions: number
}

export const diffFileStatsText = (stats: DiffFileStats) => {
	return [stats.additions > 0 ? `+${stats.additions}` : null, stats.deletions > 0 ? `-${stats.deletions}` : null].filter((part): part is string => part !== null).join(" ")
}

export const diffStatText = (pullRequest: PullRequestItem, loadingIndicator: string) => {
	if (!pullRequest.detailLoaded) return `${loadingIndicator} Loading details`
	const files = pullRequest.changedFiles === 1 ? "1 file" : `${pullRequest.changedFiles} files`
	const stats = diffFileStatsText(pullRequest)
	return stats ? `${files} ${stats}` : files
}
