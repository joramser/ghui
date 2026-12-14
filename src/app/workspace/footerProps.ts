import type { LoadStatus, PullRequestComment, PullRequestItem } from "../../features/pullRequests/model/domain.js"
import { canEditComment } from "../../features/pullRequests/comments/useCommentMutations.js"
import type { WorkspaceFooterProps } from "./WorkspaceFooter.js"

export interface ComputeFooterPropsInput {
	readonly width: number
	readonly filterMode: boolean
	readonly filterQuery: string
	readonly detailFullView: boolean
	readonly diffFullView: boolean
	readonly diffCommentRangeActive: boolean
	readonly runsFullView: boolean
	readonly runsInDetail: boolean
	readonly commentsViewActive: boolean
	readonly selectedCommentsStatus: "idle" | "loading" | "ready" | "error"
	readonly selectedOrderedComment: PullRequestComment | null
	readonly username: string | null
	readonly selectedCommentsLength: number
	readonly selectedPullRequest: PullRequestItem | null
	readonly pullRequestStatus: LoadStatus
}

export const computeFooterProps = (input: ComputeFooterPropsInput): WorkspaceFooterProps => ({
	width: input.width,
	filterMode: input.filterMode,
	showFilterClear: input.filterMode || input.filterQuery.length > 0,
	detailFullView: input.detailFullView,
	diffFullView: input.diffFullView,
	diffRangeActive: input.diffCommentRangeActive,
	runsFullView: input.runsFullView,
	runsInDetail: input.runsInDetail,
	commentsViewActive: input.commentsViewActive,
	commentsViewOnRealComment:
		input.commentsViewActive && input.selectedCommentsStatus !== "idle" && input.selectedCommentsStatus !== "loading" && input.selectedOrderedComment !== null,
	commentsViewCanEditSelected: canEditComment(input.selectedOrderedComment, input.username),
	commentsViewCount: input.selectedCommentsLength,
	canOpenDetails: input.selectedPullRequest !== null,
	canOpenDiff: input.selectedPullRequest !== null,
	canOpenComments: input.selectedPullRequest !== null,
	canDequeue: input.selectedPullRequest?.mergeQueue !== undefined,
	hasError: input.pullRequestStatus === "error",
})
