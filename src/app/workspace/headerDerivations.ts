import type { RetryProgress } from "../../item/retry.js"
import { trimCell } from "../../ui/primitives.js"

export interface HeaderDerivations {
	readonly headerRight: string
}

export const computeHeaderDerivations = (input: {
	readonly username: string | null
	readonly filterMode: boolean
	readonly visibleFilterText: string
	readonly filterPlaceholder: string
	readonly retryProgress: RetryProgress
	readonly loadingIndicator: string | null
	readonly availableWidth: number
}): HeaderDerivations => {
	const { username, availableWidth, retryProgress, visibleFilterText, loadingIndicator } = input
	if (availableWidth <= 0) return { headerRight: "" }
	const status = () => {
		if (input.filterMode) {
			if (!visibleFilterText) return `/ █ ${input.filterPlaceholder}`
			const tailWidth = availableWidth - 3
			return tailWidth > 0 ? `/ ${visibleFilterText.slice(-tailWidth)}█` : "/ █"
		}
		if (retryProgress._tag === "Retrying") return `Retry ${retryProgress.attempt}/${retryProgress.max}`
		if (visibleFilterText) return `/ ${visibleFilterText}`
		if (loadingIndicator) return `${loadingIndicator} loading`
		return username ? `@${username}` : ""
	}
	const headerRight = trimCell(status(), availableWidth)
	return { headerRight }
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
