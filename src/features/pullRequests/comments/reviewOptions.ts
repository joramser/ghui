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

export const submitReviewEventColor = (event: PullRequestReviewEvent): string => {
	switch (event) {
		case "COMMENT":
			return colors.status.review
		case "APPROVE":
			return colors.status.passing
		case "REQUEST_CHANGES":
			return colors.status.failing
	}
}
