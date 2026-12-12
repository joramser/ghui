import type { IssueItem, PullRequestComment, PullRequestItem } from "../domain.js"
import { canEditComment } from "../ui/comments/useCommentMutations.js"
import type { LoadStatus } from "../domain.js"
import type { RepositoryListItem } from "../ui/RepoList.js"
import type { WorkspaceFooterProps } from "../surfaces/WorkspaceFooter.js"
import type { WorkspaceSurface } from "../workspaceSurfaces.js"

export interface ComputeFooterPropsInput {
	readonly width: number
	readonly filterMode: boolean
	readonly filterQuery: string
	readonly showWorkspaceBack: boolean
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
	readonly selectedCommentSubject: IssueItem | PullRequestItem | null
	readonly activeWorkspaceSurface: WorkspaceSurface
	readonly selectedRepositoryItem: RepositoryListItem | null
	readonly selectedRepository: string | null
	readonly selectedPullRequest: PullRequestItem | null
	readonly pullRequestStatus: LoadStatus
	readonly issuesStatus: LoadStatus
}

export const computeFooterProps = (input: ComputeFooterPropsInput): WorkspaceFooterProps => ({
	width: input.width,
	filterMode: input.filterMode,
	showFilterClear: input.filterMode || input.filterQuery.length > 0,
	showWorkspaceBack: input.showWorkspaceBack,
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
	canOpenDetails: input.selectedCommentSubject !== null,
	canOpenRepository: input.activeWorkspaceSurface === "repos" && input.selectedRepositoryItem !== null,
	canAddRepository: input.activeWorkspaceSurface === "repos",
	canRemoveRepository: input.activeWorkspaceSurface === "repos" && input.selectedRepositoryItem !== null,
	canCycleScopeFilter: input.selectedRepository !== null && (input.activeWorkspaceSurface === "pullRequests" || input.activeWorkspaceSurface === "issues"),
	canOpenDiff: input.activeWorkspaceSurface === "pullRequests" && input.selectedPullRequest !== null,
	canOpenComments: input.selectedCommentSubject !== null,
	hasError:
		(input.activeWorkspaceSurface === "pullRequests" && input.pullRequestStatus === "error") || (input.activeWorkspaceSurface === "issues" && input.issuesStatus === "error"),
})
