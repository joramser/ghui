import { describe, expect, test } from "bun:test"
import { itemQueryCacheKey, pullRequestQueryToListInput, searchQualifier, type ItemListInput, type PullRequestQuery } from "../../../../src/features/pullRequests/model/query.js"

const prInput = (overrides: Partial<ItemListInput<"pullRequest">> = {}): ItemListInput<"pullRequest"> => ({
	kind: "pullRequest",
	mode: "authored",
	repository: null,
	cursor: null,
	pageSize: 50,
	...overrides,
})

describe("searchQualifier — pull requests", () => {
	test("authored → is:pr author:@me is:open archived:false sort:updated-desc", () => {
		expect(searchQualifier(prInput({ mode: "authored" }))).toBe("is:pr author:@me is:open archived:false sort:updated-desc")
	})

	test("assigned → is:pr assignee:@me is:open archived:false sort:updated-desc", () => {
		expect(searchQualifier(prInput({ mode: "assigned" }))).toBe("is:pr assignee:@me is:open archived:false sort:updated-desc")
	})

	test("assigned direct/team phases build expected qualifiers", () => {
		expect(searchQualifier(prInput({ mode: "assigned" }), "direct")).toBe("is:pr (assignee:@me OR user-review-requested:@me) is:open archived:false sort:updated-desc")
		expect(searchQualifier(prInput({ mode: "assigned" }), "team")).toBe(
			"is:pr review-requested:@me -user-review-requested:@me -assignee:@me is:open archived:false sort:updated-desc",
		)
	})

	test("cursor and pageSize do not appear in the qualifier", () => {
		const a = searchQualifier(prInput({ mode: "authored", cursor: null, pageSize: 50 }))
		const b = searchQualifier(prInput({ mode: "authored", cursor: "abc", pageSize: 100 }))
		expect(a).toBe(b)
	})
})

describe("itemQueryCacheKey", () => {
	test("same query → same key regardless of textFilter", () => {
		const q1: PullRequestQuery = { mode: "authored", repository: null, textFilter: "" }
		const q2: PullRequestQuery = { mode: "authored", repository: null, textFilter: "feat" }
		expect(itemQueryCacheKey("pullRequest", q1)).toBe(itemQueryCacheKey("pullRequest", q2))
	})

	test("different mode → different key", () => {
		const q1: PullRequestQuery = { mode: "authored", repository: null, textFilter: "" }
		const q2: PullRequestQuery = { mode: "assigned", repository: null, textFilter: "" }
		expect(itemQueryCacheKey("pullRequest", q1)).not.toBe(itemQueryCacheKey("pullRequest", q2))
	})
})

describe("query → ListInput round-trip through searchQualifier", () => {
	test("PullRequestQuery feeds the expected qualifier", () => {
		const query: PullRequestQuery = { mode: "assigned", repository: null, textFilter: "ignore" }
		const input = pullRequestQueryToListInput(query, null, 50)
		expect(searchQualifier(input)).toBe("is:pr assignee:@me is:open archived:false sort:updated-desc")
	})

	test("cursor is passed through but does not change the qualifier", () => {
		const query: PullRequestQuery = { mode: "authored", repository: null, textFilter: "" }
		const a = pullRequestQueryToListInput(query, null, 50)
		const b = pullRequestQueryToListInput(query, "page-2-cursor", 50)
		expect(a.cursor).toBeNull()
		expect(b.cursor).toBe("page-2-cursor")
		expect(searchQualifier(a)).toBe(searchQualifier(b))
	})
})
