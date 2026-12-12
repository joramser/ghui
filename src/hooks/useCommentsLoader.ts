import type { IssueItem, PullRequestComment, PullRequestItem } from "../domain.js"
import { errorMessage } from "../errors.js"
import { capRecord } from "../recordCap.js"
import { pullRequestDiffKey } from "../ui/diff.js"
import type { StoredCommentLoadState } from "../ui/comments/loadState.js"

// Cap of the in-memory comments cache. One entry per PR/issue ever opened;
// without a cap, day-long TUI sessions accumulate forever.
const COMMENTS_CACHE_CAP = 64

export interface UseCommentsLoaderInput {
	readonly readComments: () => Record<string, readonly PullRequestComment[]>
	readonly readCommentsLoadState: () => Record<string, StoredCommentLoadState>
	readonly setPullRequestComments: (next: (prev: Record<string, readonly PullRequestComment[]>) => Record<string, readonly PullRequestComment[]>) => void
	readonly setPullRequestCommentsLoaded: (next: (prev: Record<string, StoredCommentLoadState>) => Record<string, StoredCommentLoadState>) => void
	readonly listPullRequestComments: (input: { repository: string; number: number }) => Promise<readonly PullRequestComment[]>
	readonly listIssueComments: (input: { repository: string; number: number }) => Promise<readonly PullRequestComment[]>
	readonly flashNotice: (msg: string) => void
}

export interface CommentsLoader {
	readonly loadPullRequestComments: (pullRequest: PullRequestItem) => void
	readonly loadIssueComments: (issue: IssueItem) => void
}

export const useCommentsLoader = ({
	readCommentsLoadState,
	readComments,
	setPullRequestComments,
	setPullRequestCommentsLoaded,
	listPullRequestComments,
	listIssueComments,
	flashNotice,
}: UseCommentsLoaderInput): CommentsLoader => {
	const load = (key: string, fetch: () => Promise<readonly PullRequestComment[]>) => {
		const previousLoadState = readCommentsLoadState()[key]
		if (previousLoadState?.status === "loading") return
		const before = readComments()[key]
		const cached = before !== undefined
		// A refresh clears the entry. Ignore any older response that arrives after it.
		const pending = { status: "loading", cached } as const
		setPullRequestCommentsLoaded((current) => capRecord({ ...current, [key]: pending }, COMMENTS_CACHE_CAP))
		void fetch()
			.then((items) => {
				if (readCommentsLoadState()[key] !== pending) return
				// Do not overwrite a local reply, edit or deletion made during the request.
				setPullRequestComments((current) =>
					current[key] !== before || before?.some((comment) => comment.id.startsWith("local:")) ? current : capRecord({ ...current, [key]: items }, COMMENTS_CACHE_CAP),
				)
				setPullRequestCommentsLoaded((current) => capRecord({ ...current, [key]: { status: "ready" } }, COMMENTS_CACHE_CAP))
			})
			.catch((error) => {
				if (readCommentsLoadState()[key] !== pending) return
				const message = errorMessage(error)
				setPullRequestCommentsLoaded((current) => capRecord({ ...current, [key]: { status: "error", error: message, cached } }, COMMENTS_CACHE_CAP))
				flashNotice(message)
			})
	}

	return {
		loadPullRequestComments: (pullRequest) =>
			load(pullRequestDiffKey(pullRequest), () => listPullRequestComments({ repository: pullRequest.repository, number: pullRequest.number })),
		loadIssueComments: (issue) => load(`issue:${issue.repository}#${issue.number}`, () => listIssueComments({ repository: issue.repository, number: issue.number })),
	}
}
