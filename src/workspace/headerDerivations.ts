import type { RetryProgress } from "../ui/FooterHints.js"
import { trimCell } from "../ui/primitives.js"

export interface HeaderDerivations {
	readonly headerRight: string
	readonly headerLeftWidth: number
	readonly homeCrumb: string
	readonly breadcrumbSeparator: string
	readonly breadcrumbSeparatorText: string
	readonly headerRepoWidth: number
}

export const computeHeaderDerivations = (input: {
	readonly title: string
	readonly username: string | null
	readonly notice: string | null
	readonly filterMode: boolean
	readonly visibleFilterText: string
	readonly filterPlaceholder: string
	readonly retryProgress: RetryProgress
	readonly loadingIndicator: string | null
	readonly headerFooterWidth: number
	readonly selectedRepository: string | null
}): HeaderDerivations => {
	const { username, notice, headerFooterWidth, selectedRepository, retryProgress, visibleFilterText, loadingIndicator } = input
	const homeCrumb = input.title
	const breadcrumbSeparator = "/"
	const breadcrumbSeparatorText = ` ${breadcrumbSeparator} `
	const available = headerFooterWidth - homeCrumb.length - (selectedRepository ? breadcrumbSeparatorText.length + 1 : 0) - 1
	const status = () => {
		if (input.filterMode) return visibleFilterText ? `/ ${visibleFilterText.slice(-(available - 3))}█` : `/ █ ${input.filterPlaceholder}`
		if (notice) return notice
		if (retryProgress._tag === "Retrying") return `Retry ${retryProgress.attempt}/${retryProgress.max}`
		if (visibleFilterText) return `/ ${visibleFilterText}`
		if (loadingIndicator) return `${loadingIndicator} loading`
		return username ? `@${username}` : ""
	}
	const headerRight = trimCell(status(), available)
	const headerLeftWidth = headerFooterWidth - headerRight.length
	const headerRepoWidth = selectedRepository ? Math.max(0, headerLeftWidth - homeCrumb.length - breadcrumbSeparatorText.length) : 0
	return { headerRight, headerLeftWidth, homeCrumb, breadcrumbSeparator, breadcrumbSeparatorText, headerRepoWidth }
}

/**
 * Binary search over the sorted `groupStarts` index list. Used to map
 * a selection index back to its PR group so j/k can hop to the next
 * group's first row.
 */
export const groupIndexAt = (groupStarts: readonly number[], current: number): number => {
	if (groupStarts.length === 0) return 0
	let low = 0
	let high = groupStarts.length - 1
	while (low < high) {
		const mid = (low + high + 1) >>> 1
		if (groupStarts[mid]! <= current) low = mid
		else high = mid - 1
	}
	return low
}
