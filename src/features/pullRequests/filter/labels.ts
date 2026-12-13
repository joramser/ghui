import type { PullRequestLabel } from "../model/domain.js"

export const filterLabels = (labels: readonly PullRequestLabel[], query: string): readonly PullRequestLabel[] => {
	const normalized = query.trim().toLowerCase()
	if (normalized.length === 0) return labels
	return labels.filter((label) => label.name.toLowerCase().includes(normalized))
}
