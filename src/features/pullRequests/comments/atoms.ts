import * as Atom from "effect/reactivity/Atom"
import { GitHubService } from "../../../services/github/GitHubService.js"
import { githubRuntime } from "../../../services/runtime.js"
import { type CreatePullRequestCommentInput, type PullRequestComment, pullRequestDiffKey, type PullRequestItem, type SubmitPullRequestReviewInput } from "../model/domain.js"
import { selectedPullRequestAtom } from "../atoms.js"
import { commentsViewRowCount, orderCommentsForDisplay, type OrderedComment } from "./CommentsPane.js"
import { idleCommentLoadState, type CommentLoadState, type StoredCommentLoadState } from "./loadState.js"

// === UI state atoms ===
export const commentsViewSelectionAtom = Atom.make(0)
export const pullRequestCommentsAtom = Atom.make<Record<string, readonly PullRequestComment[]>>({}).pipe(Atom.keepAlive)
export const pullRequestCommentsLoadedAtom = Atom.make<Record<string, StoredCommentLoadState>>({}).pipe(Atom.keepAlive)

// === Derived selection atoms ===
export const selectedCommentSubjectAtom = Atom.make((get): PullRequestItem | null => get(selectedPullRequestAtom))

export const selectedCommentKeyAtom = Atom.make((get): string | null => {
	const pr = get(selectedPullRequestAtom)
	return pr ? pullRequestDiffKey(pr) : null
})

export const selectedCommentsAtom = Atom.make((get): readonly PullRequestComment[] => {
	const key = get(selectedCommentKeyAtom)
	if (!key) return []
	return get(pullRequestCommentsAtom)[key] ?? []
})

export const selectedCommentsLoadStateAtom = Atom.make((get): CommentLoadState => {
	const key = get(selectedCommentKeyAtom)
	if (!key) return idleCommentLoadState
	return get(pullRequestCommentsLoadedAtom)[key] ?? idleCommentLoadState
})

export const selectedCommentsStatusAtom = Atom.make((get): "idle" | "loading" | "ready" | "error" => get(selectedCommentsLoadStateAtom).status)

export const orderedCommentsAtom = Atom.make((get): readonly OrderedComment[] => orderCommentsForDisplay(get(selectedCommentsAtom)))

export const commentsRowCountAtom = Atom.make((get) => commentsViewRowCount(get(selectedCommentsAtom).length))

export const selectedOrderedCommentAtom = Atom.make((get): PullRequestComment | null => {
	const ordered = get(orderedCommentsAtom)
	const index = get(commentsViewSelectionAtom)
	return ordered[index]?.comment ?? null
})

export const selectedItemLabelsAtom = Atom.make((get) => get(selectedCommentSubjectAtom)?.labels ?? [])

// === Data-fetching atoms ===
// Key comment fetches by target so concurrent requests for different PRs have
// independent Effect lifetimes and cannot resolve into each other's cache slots.
export const pullRequestCommentsFor = Atom.family((key: string) => {
	const [repository = "", rawNumber = "0"] = key.split("\u0000")
	const number = Number.parseInt(rawNumber, 10)
	return githubRuntime.atom(GitHubService.use((github) => github.listPullRequestComments(repository, number))).pipe(Atom.setIdleTTL(0))
})
export const createPullRequestCommentAtom = githubRuntime.fn<CreatePullRequestCommentInput>()((input) => GitHubService.use((github) => github.createPullRequestComment(input)))
export const createPullRequestIssueCommentAtom = githubRuntime.fn<{ readonly repository: string; readonly number: number; readonly body: string }>()((input) =>
	GitHubService.use((github) => github.createPullRequestIssueComment(input.repository, input.number, input.body)),
)
export const replyToReviewCommentAtom = githubRuntime.fn<{ readonly repository: string; readonly number: number; readonly inReplyTo: string; readonly body: string }>()((input) =>
	GitHubService.use((github) => github.replyToReviewComment(input.repository, input.number, input.inReplyTo, input.body)),
)
export const editPullRequestIssueCommentAtom = githubRuntime.fn<{ readonly repository: string; readonly commentId: string; readonly body: string }>()((input) =>
	GitHubService.use((github) => github.editPullRequestIssueComment(input.repository, input.commentId, input.body)),
)
export const editReviewCommentAtom = githubRuntime.fn<{ readonly repository: string; readonly commentId: string; readonly body: string }>()((input) =>
	GitHubService.use((github) => github.editReviewComment(input.repository, input.commentId, input.body)),
)
export const deletePullRequestIssueCommentAtom = githubRuntime.fn<{ readonly repository: string; readonly commentId: string }>()((input) =>
	GitHubService.use((github) => github.deletePullRequestIssueComment(input.repository, input.commentId)),
)
export const deleteReviewCommentAtom = githubRuntime.fn<{ readonly repository: string; readonly commentId: string }>()((input) =>
	GitHubService.use((github) => github.deleteReviewComment(input.repository, input.commentId)),
)

export const submitPullRequestReviewAtom = githubRuntime.fn<SubmitPullRequestReviewInput>()((input) => GitHubService.use((github) => github.submitPullRequestReview(input)))
