import type { PullRequestItem } from "../../features/pullRequests/model/domain.js"

export interface UseListSelectionSteppingInput {
	readonly visiblePullRequests: readonly PullRequestItem[]
	readonly loadMoreSlotAvailable: boolean
	readonly groupStarts: readonly number[]
	readonly getCurrentGroupIndex: (current: number) => number
	readonly setSelectedIndex: (next: number | ((current: number) => number)) => void
}

export interface ListSelectionStepping {
	readonly stepSelected: (delta: number) => void
	readonly stepSelectedDown: (count?: number) => void
	readonly stepSelectedUp: (count?: number) => void
	readonly stepSelectedDownWithLoadMore: () => void
	readonly stepSelectedUpWrap: () => void
	readonly moveSelectedToPreviousGroup: () => void
	readonly moveSelectedToNextGroup: () => void
}

export const useListSelectionStepping = ({
	visiblePullRequests,
	loadMoreSlotAvailable,
	groupStarts,
	getCurrentGroupIndex,
	setSelectedIndex,
}: UseListSelectionSteppingInput): ListSelectionStepping => {
	const prMaxIndex = () => Math.max(0, visiblePullRequests.length - 1 + (loadMoreSlotAvailable ? 1 : 0))
	const moveSelectedToPreviousGroup = () =>
		setSelectedIndex((current) => {
			if (visiblePullRequests.length === 0 || groupStarts.length === 0) return 0
			const currentGroup = getCurrentGroupIndex(current)
			if (currentGroup <= 0) return groupStarts[groupStarts.length - 1]!
			return groupStarts[currentGroup - 1]!
		})
	const moveSelectedToNextGroup = () =>
		setSelectedIndex((current) => {
			if (visiblePullRequests.length === 0 || groupStarts.length === 0) return 0
			const currentGroup = getCurrentGroupIndex(current)
			if (currentGroup >= groupStarts.length - 1) return groupStarts[0]!
			return groupStarts[currentGroup + 1]!
		})
	const stepSelected = (delta: number) =>
		setSelectedIndex((current) => {
			if (visiblePullRequests.length === 0) return 0
			return Math.max(0, Math.min(prMaxIndex(), current + delta))
		})
	const stepSelectedDown = (count = 1) => stepSelected(count)
	const stepSelectedUp = (count = 1) => stepSelected(-count)
	const stepSelectedDownWithLoadMore = () => {
		setSelectedIndex((current) => {
			if (visiblePullRequests.length === 0) return 0
			const max = prMaxIndex()
			return current >= max ? 0 : current + 1
		})
	}
	const stepSelectedUpWrap = () => setSelectedIndex((current) => Math.max(0, current - 1))

	return { stepSelected, stepSelectedDown, stepSelectedUp, stepSelectedDownWithLoadMore, stepSelectedUpWrap, moveSelectedToPreviousGroup, moveSelectedToNextGroup }
}
