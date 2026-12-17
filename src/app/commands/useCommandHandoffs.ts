import { useEffect } from "react"
import { registerHandoff } from "./handoffs.js"
import type { PullRequestItem } from "../../features/pullRequests/model/domain.js"
import type { PullRequestView } from "../../features/pullRequests/model/pullRequestViews.js"

export interface UseCommandHandoffsInput {
	readonly renderer: { destroy: () => void }
	readonly selectedPullRequest: PullRequestItem | null
	readonly refreshPullRequests: (message?: string, options?: { readonly resetTransientState?: boolean }) => void
	readonly loadMorePullRequests: () => boolean | Promise<void> | void
	readonly loadPullRequestDiff: (pr: PullRequestItem, options?: { readonly force?: boolean; readonly includeComments?: boolean }) => void
	readonly flashNotice: (message: string) => void
	readonly switchViewTo: (view: PullRequestView) => void
	readonly openThemeModal: () => void
	readonly openMergeModal: () => void
	readonly openCommentsView: () => void
	readonly openDiffView: () => void
	readonly openChangedFilesModal: () => void
	readonly toggleDiffFilePanel: () => void
	readonly jumpDiffFile: (direction: 1 | -1) => void
	readonly jumpDiffHunk: (direction: 1 | -1) => void
	readonly moveDiffCommentThread: (direction: 1 | -1) => void
	readonly openSelectedDiffComment: () => void
	readonly toggleDiffCommentRange: () => void
	readonly openDiffCommentModal: () => void
	readonly openReplyToSelectedComment: () => void
	readonly openEditSelectedComment: () => void
	readonly openDeleteSelectedComment: () => void
}

export const useCommandHandoffs = ({
	renderer,
	selectedPullRequest,
	refreshPullRequests,
	loadMorePullRequests,
	loadPullRequestDiff,
	flashNotice,
	switchViewTo,
	openThemeModal,
	openMergeModal,
	openCommentsView,
	openDiffView,
	openChangedFilesModal,
	toggleDiffFilePanel,
	jumpDiffFile,
	jumpDiffHunk,
	moveDiffCommentThread,
	openSelectedDiffComment,
	toggleDiffCommentRange,
	openDiffCommentModal,
	openReplyToSelectedComment,
	openEditSelectedComment,
	openDeleteSelectedComment,
}: UseCommandHandoffsInput): void => {
	useEffect(() => registerHandoff("quit", () => renderer.destroy()), [renderer])
	useEffect(() => registerHandoff("refreshPullRequests", () => refreshPullRequests("Refreshed", { resetTransientState: true })), [refreshPullRequests])
	useEffect(() => registerHandoff("loadMorePullRequests", () => void loadMorePullRequests()), [loadMorePullRequests])
	useEffect(() => registerHandoff("openThemeModal", openThemeModal), [openThemeModal])
	useEffect(() => registerHandoff("openMergeModal", openMergeModal), [openMergeModal])
	useEffect(() => registerHandoff("openCommentsView", openCommentsView), [openCommentsView])
	useEffect(() => registerHandoff("openDiffView", openDiffView), [openDiffView])
	useEffect(
		() =>
			registerHandoff("reloadDiff", () => {
				if (!selectedPullRequest) return
				loadPullRequestDiff(selectedPullRequest, { force: true, includeComments: true })
				flashNotice(`Refreshing diff for #${selectedPullRequest.number}`)
			}),
		[selectedPullRequest, loadPullRequestDiff, flashNotice],
	)
	useEffect(() => registerHandoff("openChangedFilesModal", openChangedFilesModal), [openChangedFilesModal])
	useEffect(() => registerHandoff("toggleDiffFilePanel", toggleDiffFilePanel), [toggleDiffFilePanel])
	useEffect(() => registerHandoff("jumpDiffFileNext", () => jumpDiffFile(1)), [jumpDiffFile])
	useEffect(() => registerHandoff("jumpDiffFilePrevious", () => jumpDiffFile(-1)), [jumpDiffFile])
	useEffect(() => registerHandoff("jumpDiffHunkNext", () => jumpDiffHunk(1)), [jumpDiffHunk])
	useEffect(() => registerHandoff("jumpDiffHunkPrevious", () => jumpDiffHunk(-1)), [jumpDiffHunk])
	useEffect(() => registerHandoff("moveDiffCommentThreadNext", () => moveDiffCommentThread(1)), [moveDiffCommentThread])
	useEffect(() => registerHandoff("moveDiffCommentThreadPrevious", () => moveDiffCommentThread(-1)), [moveDiffCommentThread])
	useEffect(() => registerHandoff("openSelectedDiffComment", openSelectedDiffComment), [openSelectedDiffComment])
	useEffect(() => registerHandoff("toggleDiffCommentRange", toggleDiffCommentRange), [toggleDiffCommentRange])
	useEffect(() => registerHandoff("openDiffCommentModal", openDiffCommentModal), [openDiffCommentModal])
	useEffect(() => registerHandoff("openReplyToSelectedComment", openReplyToSelectedComment), [openReplyToSelectedComment])
	useEffect(() => registerHandoff("openEditSelectedComment", openEditSelectedComment), [openEditSelectedComment])
	useEffect(() => registerHandoff("openDeleteSelectedComment", openDeleteSelectedComment), [openDeleteSelectedComment])
	useEffect(() => registerHandoff("viewAuthored", () => switchViewTo({ _tag: "Queue", mode: "authored", repository: null })), [switchViewTo])
	useEffect(() => registerHandoff("viewAssigned", () => switchViewTo({ _tag: "Queue", mode: "assigned", repository: null })), [switchViewTo])
	useEffect(() => registerHandoff("viewMergeQueue", () => switchViewTo({ _tag: "Queue", mode: "mergeQueue", repository: null })), [switchViewTo])
}
