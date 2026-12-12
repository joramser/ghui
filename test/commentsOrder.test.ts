import { expect, test } from "bun:test"
import type { PullRequestComment } from "../src/domain.ts"
import { orderCommentsForDisplay } from "../src/ui/CommentsPane.tsx"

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
