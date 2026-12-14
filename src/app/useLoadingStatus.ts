import { useEffect } from "react"
import type { CloseModalState, DequeueModalState, LabelModalState, MergeModalState, PullRequestStateModalState, SubmitReviewModalState } from "./modals/types.js"
import type { PullRequestDiffState } from "../features/pullRequests/diff/diff.js"
import type { DetailHydrationState } from "../features/pullRequests/detail/useDetailHydration.js"
import { SPINNER_FRAMES } from "../ui/spinner.js"
import { useSpinnerFrame } from "../ui/useSpinnerFrame.js"

interface PullRequestLoadShape {
	readonly fetchedAt?: Date | null
}

interface PullRequestResult {
	readonly waiting: boolean
}

export interface UseLoadingStatusInput {
	readonly selectedPullRequestDetailKey: string | null
	readonly detailHydrationState: Readonly<Record<string, DetailHydrationState>>
	readonly pullRequestResult: PullRequestResult
	readonly pullRequestLoad: PullRequestLoadShape | null
	readonly pullRequestStatus: "loading" | "ready" | "error"
	readonly isLoadingMorePullRequests: boolean
	readonly selectedCommentsStatus: "idle" | "loading" | "ready" | "error"
	readonly selectedDiffState: PullRequestDiffState | undefined
	readonly labelModal: LabelModalState
	readonly closeModal: CloseModalState
	readonly dequeueModal: DequeueModalState
	readonly pullRequestStateModal: PullRequestStateModalState
	readonly mergeModal: MergeModalState
	readonly submitReviewModal: SubmitReviewModalState
	readonly isInitialLoading: boolean
	readonly startupLoadComplete: boolean
	readonly setStartupLoadComplete: (next: boolean) => void
}

export interface LoadingStatus {
	readonly selectedPullRequestDetailError: string | null
	readonly isHydratingPullRequestDetails: boolean
	readonly isRefreshingPullRequests: boolean
	readonly isActiveSurfaceLoading: boolean
	readonly hasActiveLoadingIndicator: boolean
	readonly loadingFrame: number
	readonly loadingIndicator: string
}

export const useLoadingStatus = ({
	selectedPullRequestDetailKey,
	detailHydrationState,
	pullRequestResult,
	pullRequestLoad,
	pullRequestStatus,
	isLoadingMorePullRequests,
	selectedCommentsStatus,
	selectedDiffState,
	labelModal,
	closeModal,
	dequeueModal,
	pullRequestStateModal,
	mergeModal,
	submitReviewModal,
	isInitialLoading,
	startupLoadComplete,
	setStartupLoadComplete,
}: UseLoadingStatusInput): LoadingStatus => {
	const selectedPullRequestDetailHydrationState = selectedPullRequestDetailKey ? (detailHydrationState[selectedPullRequestDetailKey] ?? null) : null
	const selectedPullRequestDetailError = selectedPullRequestDetailHydrationState?._tag === "Error" ? (selectedPullRequestDetailHydrationState.message ?? null) : null
	const isHydratingPullRequestDetails = selectedPullRequestDetailHydrationState?._tag === "Loading"
	const isRefreshingPullRequests = pullRequestResult.waiting && pullRequestLoad !== null
	const isActiveSurfaceLoading = pullRequestStatus === "loading" || isRefreshingPullRequests || isHydratingPullRequestDetails || isLoadingMorePullRequests
	const hasActiveLoadingIndicator =
		pullRequestResult.waiting ||
		isHydratingPullRequestDetails ||
		isLoadingMorePullRequests ||
		selectedCommentsStatus === "loading" ||
		labelModal.loading ||
		closeModal.running ||
		dequeueModal.running ||
		pullRequestStateModal.running ||
		mergeModal.loading ||
		mergeModal.running ||
		submitReviewModal.running ||
		selectedDiffState?._tag === "Loading"
	const loadingFrame = useSpinnerFrame({ active: hasActiveLoadingIndicator, reset: isInitialLoading })
	const loadingIndicator = SPINNER_FRAMES[loadingFrame % SPINNER_FRAMES.length]!

	useEffect(() => {
		if (startupLoadComplete || pullRequestStatus === "loading") return
		setStartupLoadComplete(true)
	}, [startupLoadComplete, pullRequestStatus, setStartupLoadComplete])

	return {
		selectedPullRequestDetailError,
		isHydratingPullRequestDetails,
		isRefreshingPullRequests,
		isActiveSurfaceLoading,
		hasActiveLoadingIndicator,
		loadingFrame,
		loadingIndicator,
	}
}
