import { useEffect, useEffectEvent, useLayoutEffect, useRef } from "react"
import type { ViewMode } from "../workspace/viewMode.js"
import type { IssueItem, PullRequestComment, PullRequestItem } from "../domain.js"
import { errorMessage } from "../errors.js"

const COMMENTS_REFRESH_MS = 30_000

interface OrderedComment {
	readonly comment: PullRequestComment
}

export interface UseCommentsViewActionsInput {
	readonly activeWorkspaceSurface: string
	readonly activeCommentKey: string | null
	readonly selectedIssue: IssueItem | null
	readonly selectedPullRequest: PullRequestItem | null
	readonly selectedComments: readonly PullRequestComment[]
	readonly orderedComments: readonly OrderedComment[]
	readonly commentsViewSelection: number
	readonly commentsRowCount: number
	readonly selectedOrderedComment: PullRequestComment | null
	readonly setViewMode: (mode: ViewMode) => void
	readonly setCommentsViewSelection: (next: number | ((current: number) => number)) => void
	readonly loadPullRequestComments: (pr: PullRequestItem) => void
	readonly loadIssueComments: (issue: IssueItem) => void
	readonly openNewIssueCommentModal: () => void
	readonly openReplyToSelectedComment: () => void
	readonly openUrl: (url: string) => Promise<unknown>
	readonly flashNotice: (msg: string) => void
}

export interface CommentsViewActions {
	readonly openCommentsView: () => void
	readonly closeCommentsView: () => void
	readonly moveCommentsSelection: (delta: number) => void
	readonly setCommentsSelection: (index: number) => void
	readonly confirmCommentSelection: () => void
	readonly openSelectedCommentInBrowser: () => void
	readonly refreshSelectedComments: () => void
}

/**
 * Imperative actions for the full-screen comments view. The view shows
 * either a PR's or an issue's comments; each action picks the right
 * subject based on `activeWorkspaceSurface`. j/k navigates the visual
 * (threaded) order via `commentsRowCount`, which accounts for reply
 * indentation and the trailing "new comment" placeholder row.
 */
export const useCommentsViewActions = ({
	activeWorkspaceSurface,
	activeCommentKey,
	selectedIssue,
	selectedPullRequest,
	selectedComments,
	orderedComments,
	commentsViewSelection,
	commentsRowCount,
	selectedOrderedComment,
	setViewMode,
	setCommentsViewSelection,
	loadPullRequestComments,
	loadIssueComments,
	openNewIssueCommentModal,
	openReplyToSelectedComment,
	openUrl,
	flashNotice,
}: UseCommentsViewActionsInput): CommentsViewActions => {
	const openCommentsView = () => {
		if (activeWorkspaceSurface === "issues" ? !selectedIssue : !selectedPullRequest) return
		setViewMode("comments")
		setCommentsViewSelection(0)
	}

	const closeCommentsView = () => setViewMode("list")

	const moveCommentsSelection = (delta: number) =>
		setCommentsViewSelection((current) => {
			const max = commentsRowCount - 1
			return Math.max(0, Math.min(max, current + delta))
		})

	const setCommentsSelection = (index: number) => {
		const max = commentsRowCount - 1
		setCommentsViewSelection(Math.max(0, Math.min(max, index)))
	}

	const confirmCommentSelection = () => {
		if (commentsViewSelection >= selectedComments.length) {
			openNewIssueCommentModal()
			return
		}
		openReplyToSelectedComment()
	}

	const openSelectedCommentInBrowser = () => {
		const comment = selectedOrderedComment
		if (!comment?.url) return
		void openUrl(comment.url)
			.then(() => flashNotice(`Opened ${comment.url}`))
			.catch((error) => flashNotice(errorMessage(error)))
	}

	const refreshSelectedComments = () => {
		if (activeWorkspaceSurface === "issues") {
			if (selectedIssue) loadIssueComments(selectedIssue)
		} else if (selectedPullRequest) {
			loadPullRequestComments(selectedPullRequest)
		}
	}

	// Use the current subject without restarting the timer on every render.
	const refresh = useEffectEvent(refreshSelectedComments)
	useEffect(() => {
		if (!activeCommentKey) return
		refresh()
		const timer = globalThis.setInterval(() => refresh(), COMMENTS_REFRESH_MS)
		return () => globalThis.clearInterval(timer)
	}, [activeCommentKey])

	// Follow the newest thread at the top. Below it, keep the same comment
	// selected when a new reply changes the thread order.
	const previous = useRef({ key: activeCommentKey, rows: orderedComments })
	useLayoutEffect(() => {
		const { key, rows } = previous.current
		previous.current = { key: activeCommentKey, rows: orderedComments }
		if (!activeCommentKey) return
		if (key !== activeCommentKey) {
			setCommentsViewSelection(0)
			return
		}
		if (rows === orderedComments || commentsViewSelection === 0) return
		const selected = rows[commentsViewSelection]?.comment
		const index = selected ? orderedComments.findIndex(({ comment }) => comment.id === selected.id && comment._tag === selected._tag) : orderedComments.length
		const next = index >= 0 ? index : Math.min(commentsViewSelection, Math.max(0, orderedComments.length - 1))
		if (next !== commentsViewSelection) setCommentsViewSelection(next)
	}, [activeCommentKey, orderedComments, commentsViewSelection, setCommentsViewSelection])

	return { openCommentsView, closeCommentsView, moveCommentsSelection, setCommentsSelection, confirmCommentSelection, openSelectedCommentInBrowser, refreshSelectedComments }
}
