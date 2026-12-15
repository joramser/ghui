import type { PullRequestItem, PullRequestLabel, SubmitPullRequestReviewInput } from "./model/domain.js"
import type { FlashNotice } from "../../app/notice/useFlashNotice.js"
import { errorMessage } from "../../errors.js"
import { filterLabels } from "./filter/labels.js"
import type { CloseModalState, DequeueModalState, LabelModalState, PullRequestStateModalState, SubmitReviewModalState } from "../../app/modals/types.js"

interface SubmitReviewOption {
	readonly event: SubmitPullRequestReviewInput["event"]
	readonly title: string
}

export interface UseItemModalActionsInput {
	readonly pullRequestStateModal: PullRequestStateModalState
	readonly setPullRequestStateModal: (next: PullRequestStateModalState | ((prev: PullRequestStateModalState) => PullRequestStateModalState)) => void
	readonly closeModal: CloseModalState
	readonly dequeueModal: DequeueModalState
	readonly setDequeueModal: (next: DequeueModalState | ((prev: DequeueModalState) => DequeueModalState)) => void
	readonly labelModal: LabelModalState
	readonly setLabelModal: (next: LabelModalState | ((prev: LabelModalState) => LabelModalState)) => void
	readonly submitReviewModal: SubmitReviewModalState
	readonly setSubmitReviewModal: (next: SubmitReviewModalState | ((prev: SubmitReviewModalState) => SubmitReviewModalState)) => void
	readonly submitReviewOptions: readonly SubmitReviewOption[]
	readonly reviewStatusAfterSubmit: Readonly<Record<string, PullRequestItem["reviewStatus"] | null>>
	readonly pullRequests: readonly PullRequestItem[]
	readonly closeActiveModal: () => void
	readonly flashNotice: FlashNotice
	readonly updatePullRequest: (url: string, transform: (pr: PullRequestItem) => PullRequestItem) => void
	readonly markPullRequestCompleted: (pr: PullRequestItem, state: "closed" | "merged") => void
	readonly restoreOptimisticPullRequest: (pr: PullRequestItem) => void
	readonly refreshPullRequests: (message?: string, options?: { readonly resetTransientState?: boolean }) => void
	readonly toggleDraftStatus: (input: { repository: string; number: number; isDraft: boolean }) => Promise<unknown>
	readonly closePullRequest: (input: { repository: string; number: number }) => Promise<unknown>
	readonly dequeuePullRequest: (input: { repository: string; number: number; pullRequestId?: string | null }) => Promise<unknown>
	readonly refreshMergeQueue: () => void
	readonly submitPullRequestReview: (input: SubmitPullRequestReviewInput) => Promise<unknown>
	readonly addPullRequestLabel: (input: { repository: string; number: number; label: string }) => Promise<unknown>
	readonly removePullRequestLabel: (input: { repository: string; number: number; label: string }) => Promise<unknown>
}

export interface ItemModalActions {
	readonly movePullRequestStateSelection: () => void
	readonly confirmPullRequestStateChange: () => void
	readonly confirmCloseModal: () => void
	readonly confirmDequeueModal: () => void
	readonly toggleLabelAtIndex: () => void
	readonly confirmSubmitReview: () => void
}

export const useItemModalActions = (input: UseItemModalActionsInput): ItemModalActions => {
	const {
		pullRequestStateModal,
		setPullRequestStateModal,
		closeModal,
		dequeueModal,
		setDequeueModal,
		labelModal,
		setLabelModal,
		submitReviewModal,
		setSubmitReviewModal,
		submitReviewOptions,
		reviewStatusAfterSubmit,
		pullRequests,
		closeActiveModal,
		flashNotice,
		updatePullRequest,
		markPullRequestCompleted,
		restoreOptimisticPullRequest,
		refreshPullRequests,
		toggleDraftStatus,
		closePullRequest,
		dequeuePullRequest,
		refreshMergeQueue,
		submitPullRequestReview,
		addPullRequestLabel,
		removePullRequestLabel,
	} = input

	const movePullRequestStateSelection = () => {
		setPullRequestStateModal((current) => ({ ...current, selectedIsDraft: !current.selectedIsDraft }))
	}

	const confirmPullRequestStateChange = () => {
		if (!pullRequestStateModal.repository || pullRequestStateModal.number === null || !pullRequestStateModal.url || pullRequestStateModal.running) return
		const { repository, number, url, isDraft, selectedIsDraft } = pullRequestStateModal
		if (selectedIsDraft === isDraft) {
			closeActiveModal()
			return
		}
		const previousPullRequest = pullRequests.find((pullRequest) => pullRequest.url === url) ?? null
		const nextReviewStatus = selectedIsDraft ? "draft" : "review"
		if (previousPullRequest) {
			updatePullRequest(url, (pullRequest) => ({ ...pullRequest, reviewStatus: nextReviewStatus }))
		}
		closeActiveModal()
		flashNotice(selectedIsDraft ? `Converted #${number} to draft` : `Marked #${number} ready for review`, "success")
		void toggleDraftStatus({ repository, number, isDraft }).catch((error) => {
			if (previousPullRequest) updatePullRequest(url, () => previousPullRequest)
			flashNotice(errorMessage(error), "error")
		})
	}

	const confirmCloseModal = () => {
		if (!closeModal.repository || closeModal.number === null || !closeModal.url) return
		const { repository, number, url } = closeModal
		closeActiveModal()
		flashNotice(`Closed #${number}`, "success")

		const previousPullRequest = pullRequests.find((pullRequest) => pullRequest.url === url) ?? null
		if (previousPullRequest) markPullRequestCompleted(previousPullRequest, "closed")
		void closePullRequest({ repository, number })
			.then(() => refreshPullRequests())
			.catch((error) => {
				if (previousPullRequest) restoreOptimisticPullRequest(previousPullRequest)
				flashNotice(errorMessage(error), "error")
			})
	}

	const confirmDequeueModal = () => {
		if (!dequeueModal.repository || dequeueModal.number === null || dequeueModal.running) return
		const { repository, number, pullRequestId } = dequeueModal
		setDequeueModal((current) => ({ ...current, running: true, error: null }))
		void dequeuePullRequest({ repository, number, pullRequestId })
			.then(() => {
				closeActiveModal()
				refreshMergeQueue()
				refreshPullRequests(`Removed #${number} from merge queue`)
			})
			.catch((error) => {
				const message = errorMessage(error)
				setDequeueModal((current) => ({ ...current, running: false, error: message }))
				flashNotice(message, "error")
			})
	}

	const toggleLabelAtIndex = () => {
		const target = labelModal.target
		if (!target) return
		const filtered = filterLabels(labelModal.availableLabels, labelModal.query)
		const label = filtered[labelModal.selectedIndex]
		if (!label) return
		const isActive = target.labels.some((l) => l.name.toLowerCase() === label.name.toLowerCase())
		const updateSelectedLabels = (labels: readonly PullRequestLabel[]) => {
			updatePullRequest(target.url, (pr) => ({ ...pr, labels }))
			setLabelModal((current) => (current.target?.url === target.url ? { ...current, target: { ...target, labels } } : current))
		}
		const restorePreviousLabels = () => {
			updateSelectedLabels(target.labels)
		}
		const { repository, number } = target

		if (isActive) {
			updateSelectedLabels(target.labels.filter((l) => l.name.toLowerCase() !== label.name.toLowerCase()))
			void removePullRequestLabel({ repository, number, label: label.name })
				.then(() => flashNotice(`Removed ${label.name} from #${number}`, "success"))
				.catch((error) => {
					restorePreviousLabels()
					flashNotice(errorMessage(error), "error")
				})
		} else {
			updateSelectedLabels([...target.labels, { name: label.name, color: label.color }])
			void addPullRequestLabel({ repository, number, label: label.name })
				.then(() => flashNotice(`Added ${label.name} to #${number}`, "success"))
				.catch((error) => {
					restorePreviousLabels()
					flashNotice(errorMessage(error), "error")
				})
		}
	}

	const confirmSubmitReview = () => {
		if (!submitReviewModal.repository || submitReviewModal.number === null || submitReviewModal.running) return
		const option = submitReviewOptions[submitReviewModal.selectedIndex]
		if (!option) return
		const repository = submitReviewModal.repository
		const number = submitReviewModal.number
		const body = submitReviewModal.body.trim()
		const targetPullRequest = pullRequests.find((pullRequest) => pullRequest.repository === repository && pullRequest.number === number) ?? null
		const nextReviewStatus = reviewStatusAfterSubmit[option.event]

		setSubmitReviewModal((current) => ({ ...current, running: true, error: null }))
		void submitPullRequestReview({ repository, number, event: option.event, body })
			.then(() => {
				if (targetPullRequest && nextReviewStatus) {
					updatePullRequest(targetPullRequest.url, (pullRequest) => ({ ...pullRequest, reviewStatus: nextReviewStatus }))
				}
				closeActiveModal()
				flashNotice(`Submitted ${option.title.toLowerCase()} review for #${number}`, "success")
			})
			.catch((error) => {
				setSubmitReviewModal((current) => ({ ...current, running: false, error: errorMessage(error) }))
				flashNotice(errorMessage(error), "error")
			})
	}

	return {
		movePullRequestStateSelection,
		confirmPullRequestStateChange,
		confirmCloseModal,
		confirmDequeueModal,
		toggleLabelAtIndex,
		confirmSubmitReview,
	}
}
