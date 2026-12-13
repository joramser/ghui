import { expect, test } from "bun:test"
import type { PullRequestComment } from "../../../../src/features/pullRequests/model/domain.ts"
import { quotedReplyBody } from "../../../../src/features/pullRequests/comments/commentDisplay.tsx"
import { orderCommentsForDisplay } from "../../../../src/features/pullRequests/comments/CommentsPane.tsx"

const review = (id: string, time: number | null, inReplyTo: string | null = null): PullRequestComment => ({
	_tag: "review-comment",
	id,
	inReplyTo,
	createdAt: time === null ? null : new Date(time),
	author: "reviewer",
	body: id,
	url: null,
	path: "file.ts",
	line: 1,
	side: "RIGHT",
})

test("a new reply brings its thread to the top with the newest replies first", () => {
	const comments = [review("undated", null), review("first reply", 2, "root"), review("other", 3), review("latest reply", 4, "root"), review("root", 1)]
	expect(orderCommentsForDisplay(comments).map(({ comment, indent }) => [comment.id, indent])).toEqual([
		["root", 0],
		["latest reply", 1],
		["first reply", 1],
		["other", 0],
		["undated", 0],
	])
})

test("a quoted reply stays under its written review", () => {
	const parent: PullRequestComment = { _tag: "review-body", id: "review:1", author: "alex", body: "Please add a test", url: null, createdAt: new Date(1) }
	const reply: PullRequestComment = { _tag: "comment", id: "1", author: "me", body: quotedReplyBody(parent.author, parent.body) + "Done", url: null, createdAt: new Date(3) }
	expect(orderCommentsForDisplay([parent, review("other", 2), reply]).map(({ comment, indent }) => [comment.id, indent])).toEqual([
		["review:1", 0],
		["1", 1],
		["other", 0],
	])
})
