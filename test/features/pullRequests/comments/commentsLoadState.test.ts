import { describe, expect, test } from "bun:test"
import type { PullRequestComment, PullRequestItem } from "../../../../src/features/pullRequests/model/domain.js"
import { useCommentsLoader } from "../../../../src/features/pullRequests/comments/useCommentsLoader.js"
import { commentsHeaderStatus, commentsPaneMode, hasCachedComments, type StoredCommentLoadState } from "../../../../src/features/pullRequests/comments/loadState.js"
import { pullRequestDiffKey } from "../../../../src/features/pullRequests/model/domain.js"

const pullRequest = { repository: "owner/repo", number: 42, headRefOid: "abc123" } as PullRequestItem
const key = pullRequestDiffKey(pullRequest)

const deferred = <A>() => {
	let resolve!: (value: A) => void
	let reject!: (error: unknown) => void
	const promise = new Promise<A>((onResolve, onReject) => {
		resolve = onResolve
		reject = onReject
	})
	return { promise, resolve, reject }
}

const flushPromises = () => new Promise((resolve) => setTimeout(resolve, 0))

describe("comments load state", () => {
	test("retains an uncached loading failure as a persistent error", async () => {
		let states: Record<string, StoredCommentLoadState> = {}
		let comments: Record<string, readonly PullRequestComment[]> = {}
		const request = deferred<readonly PullRequestComment[]>()
		const notices: string[] = []
		const loader = useCommentsLoader({
			readCommentsLoadState: () => states,
			readComments: () => comments,
			setPullRequestComments: (update) => {
				comments = update(comments)
			},
			setPullRequestCommentsLoaded: (update) => {
				states = update(states)
			},
			listPullRequestComments: () => request.promise,
			flashNotice: (message) => notices.push(message),
		})

		loader.loadPullRequestComments(pullRequest)
		expect(states[key]).toEqual({ status: "loading", cached: false })

		request.reject(new Error("GitHub unavailable"))
		await flushPromises()

		expect(states[key]).toEqual({ status: "error", error: "GitHub unavailable", cached: false })
		expect(notices).toEqual(["GitHub unavailable"])
	})

	test("keeps cached comments while a refresh loads and fails", async () => {
		const cachedComment = { id: "cached" } as PullRequestComment
		let states: Record<string, StoredCommentLoadState> = { [key]: { status: "ready" } }
		let comments: Record<string, readonly PullRequestComment[]> = { [key]: [cachedComment] }
		const request = deferred<readonly PullRequestComment[]>()
		const loader = useCommentsLoader({
			readCommentsLoadState: () => states,
			readComments: () => comments,
			setPullRequestComments: (update) => {
				comments = update(comments)
			},
			setPullRequestCommentsLoaded: (update) => {
				states = update(states)
			},
			listPullRequestComments: () => request.promise,
			flashNotice: () => {},
		})

		loader.loadPullRequestComments(pullRequest)
		expect(states[key]).toEqual({ status: "loading", cached: true })
		expect(comments[key]).toEqual([cachedComment])

		request.reject(new Error("refresh failed"))
		await flushPromises()

		expect(states[key]).toEqual({ status: "error", error: "refresh failed", cached: true })
		expect(comments[key]).toEqual([cachedComment])
	})

	test("coalesces overlapping refreshes and preserves a reply posted during a fetch", async () => {
		let states: Record<string, StoredCommentLoadState> = {}
		let comments: Record<string, readonly PullRequestComment[]> = {}
		const request = deferred<readonly PullRequestComment[]>()
		let calls = 0
		const loader = useCommentsLoader({
			readCommentsLoadState: () => states,
			readComments: () => comments,
			setPullRequestComments: (update) => {
				comments = update(comments)
			},
			setPullRequestCommentsLoaded: (update) => {
				states = update(states)
			},
			listPullRequestComments: () => {
				calls++
				return request.promise
			},
			flashNotice: () => {},
		})
		loader.loadPullRequestComments(pullRequest)
		loader.loadPullRequestComments(pullRequest)
		expect(calls).toBe(1)
		const reply = { id: "new" } as PullRequestComment
		comments = { [key]: [reply] }
		request.resolve([])
		await flushPromises()
		expect(comments[key]).toEqual([reply])
		expect(states[key]).toEqual({ status: "ready" })
	})
	test("selects centered loading only for uncached loads", () => {
		expect(commentsPaneMode({ status: "idle" })).toBe("loading")
		expect(commentsPaneMode({ status: "loading", cached: false })).toBe("loading")
		expect(commentsPaneMode({ status: "loading", cached: true })).toBe("comments")
		expect(commentsPaneMode({ status: "error", error: "nope", cached: false })).toBe("error")
		expect(commentsPaneMode({ status: "error", error: "nope", cached: true })).toBe("comments")
		expect(hasCachedComments({ status: "idle" })).toBe(false)
		expect(hasCachedComments({ status: "loading", cached: false })).toBe(false)
		expect(hasCachedComments({ status: "loading", cached: true })).toBe(true)
		expect(hasCachedComments({ status: "ready" })).toBe(true)
		expect(hasCachedComments({ status: "error", error: "nope", cached: true })).toBe(true)
	})

	test("uses the header loading indicator during cached refresh", () => {
		expect(commentsHeaderStatus({ status: "loading", cached: true }, "2 comments", "◐")).toBe("◐ loading")
		expect(commentsHeaderStatus({ status: "ready" }, "2 comments", "◐")).toBe("2 comments")
		expect(commentsHeaderStatus({ status: "error", error: "nope", cached: true }, "2 comments", "◐")).toBe("! load failed")
	})
})
