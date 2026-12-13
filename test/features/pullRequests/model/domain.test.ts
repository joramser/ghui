import { describe, expect, test } from "bun:test"
import { pullRequestQueueSearchQualifier } from "../../../../src/features/pullRequests/model/domain.js"
import { viewCacheKey } from "../../../../src/features/pullRequests/model/pullRequestViews.js"

describe("pullRequestQueueSearchQualifier", () => {
	test("authored mode → author:@me excluding archived repositories", () => {
		expect(pullRequestQueueSearchQualifier("authored")).toBe("author:@me archived:false")
	})

	test("assigned mode → assignee:@me excluding archived repositories", () => {
		expect(pullRequestQueueSearchQualifier("assigned")).toBe("assignee:@me archived:false")
	})
})

describe("viewCacheKey", () => {
	test("queue view key uses the unified item-query cache key", () => {
		expect(viewCacheKey({ _tag: "Queue", mode: "authored", repository: null })).toBe("pullRequest:authored:_")
		expect(viewCacheKey({ _tag: "Queue", mode: "assigned", repository: null })).toBe("pullRequest:assigned:_")
	})
})
