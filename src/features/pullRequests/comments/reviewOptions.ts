import { colors } from "../../../preferences/colors.js"
import type { PullRequestReviewEvent } from "../model/domain.js"

export interface SubmitReviewOption {
	readonly event: PullRequestReviewEvent
	readonly title: string
	readonly description: string
}

export const submitReviewOptions: readonly SubmitReviewOption[] = [
	{ event: "COMMENT", title: "Comment", description: "Submit a general review without changing status" },
	{ event: "APPROVE", title: "Approve", description: "Approve this pull request" },
	{ event: "REQUEST_CHANGES", title: "Request changes", description: "Block merge until follow-up changes are made" },
]

const submitReviewEventColors = {
	COMMENT: colors.status.review,
	APPROVE: colors.status.passing,
	REQUEST_CHANGES: colors.status.failing,
} satisfies Record<PullRequestReviewEvent, string>

export const submitReviewEventColor = (event: PullRequestReviewEvent): string => submitReviewEventColors[event]
