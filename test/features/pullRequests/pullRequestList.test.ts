import { describe, expect, test } from "bun:test"
import { groupAuthored } from "../../../src/features/pullRequests/presentation.ts"
import type { PullRequestItem } from "../../../src/features/pullRequests/model/domain.ts"
import { buildPullRequestListRows, pullRequestListRowIndex, pullRequestListVisualLineCount } from "../../../src/features/pullRequests/PullRequestList.tsx"

const pullRequest = (overrides: Partial<PullRequestItem> = {}): PullRequestItem => ({
	repository: "owner/repo",
	author: "author",
	headRefOid: "abc123",
	headRefName: "feature/pagination",
	baseRefName: "main",
	defaultBranchName: "main",
	number: 1,
	title: "Update pagination",
	body: "",
	labels: [],
	additions: 0,
	deletions: 0,
	changedFiles: 0,
	state: "open",
	reviewStatus: "none",
	checkStatus: "none",
	checkSummary: null,
	checks: [],
	autoMergeEnabled: false,
	detailLoaded: false,
	createdAt: new Date("2026-01-01T00:00:00Z"),
	updatedAt: new Date("2026-01-01T00:00:00Z"),
	closedAt: null,
	url: "https://github.com/owner/repo/pull/1",
	...overrides,
})

describe("buildPullRequestListRows", () => {
	test("only adds headers to multi-repository dates and counts them in scroll offsets", () => {
		const now = new Date(2026, 1, 5, 12)
		const items = ["z/api", "a/api", "z/api", "z/api"].map((repository, i) =>
			pullRequest({ repository, number: i + 1, url: String(i), createdAt: i === 3 ? new Date(2026, 1, 4, 12) : now }),
		)
		const rows = buildPullRequestListRows({
			groups: groupAuthored(items, now),
			status: "ready",
			error: null,
			filterText: "",
			loadedCount: 4,
			hasMore: true,
			isLoadingMore: false,
			compact: true,
			showTitle: false,
		})
		expect(
			rows.map((row) => (row._tag === "group" ? row.label : row._tag === "repository" ? row.repository : row._tag === "pull-request" ? row.pullRequest.number : row._tag)),
		).toEqual(["Today", "z/api", 1, 3, "a/api", 2, "Yesterday", 4, "load-more"])
		expect(pullRequestListRowIndex(rows, "3")).toBe(7)
		expect(pullRequestListRowIndex(rows, null, true)).toBe(8)
		expect(pullRequestListVisualLineCount(rows)).toBe(9)
	})
	test("omits repository headings for several assignments from the same repo", () => {
		const items = [pullRequest(), pullRequest({ number: 2, url: "second" })]
		const rows = buildPullRequestListRows({
			groups: [["Direct", items]],
			status: "ready",
			error: null,
			filterText: "",
			loadedCount: 2,
			hasMore: false,
			isLoadingMore: false,
			compact: true,
			showTitle: false,
		})
		expect(rows.map((row) => row._tag)).toEqual(["group", "pull-request", "pull-request"])
	})
	test("shows a loaded-count footer when more pull requests are available", () => {
		const rows = buildPullRequestListRows({
			groups: [["owner/repo", [pullRequest()]]],
			status: "ready",
			error: null,
			filterText: "",
			loadedCount: 50,
			hasMore: true,
			isLoadingMore: false,
		})

		expect(rows.at(-1)).toEqual({ _tag: "load-more", text: "↓ Press enter to load more  ·  50 loaded" })
	})

	test("shows an in-progress footer while loading the next page", () => {
		const rows = buildPullRequestListRows({
			groups: [["owner/repo", [pullRequest()]]],
			status: "ready",
			error: null,
			filterText: "",
			loadedCount: 50,
			hasMore: true,
			isLoadingMore: true,
			loadingIndicator: "⠋",
		})

		expect(rows.at(-1)).toEqual({ _tag: "load-more", text: "⠋ Loading more pull requests... (50 loaded)" })
	})

	test("maps pull requests to their first visual line", () => {
		const first = pullRequest({ number: 1, url: "https://github.com/owner/repo/pull/1" })
		const second = pullRequest({ number: 2, url: "https://github.com/owner/repo/pull/2" })
		const rows = buildPullRequestListRows({
			groups: [["owner/repo", [first, second]]],
			status: "ready",
			error: null,
			filterText: "",
			loadedCount: 2,
			hasMore: false,
			isLoadingMore: false,
		})

		expect(pullRequestListRowIndex(rows, first.url)).toBe(2)
		expect(pullRequestListRowIndex(rows, second.url)).toBe(4)
	})

	test("uses one visual line per pull request in authored-only views", () => {
		const first = pullRequest({ number: 1, url: "https://github.com/owner/repo/pull/1" })
		const second = pullRequest({ number: 2, url: "https://github.com/owner/repo/pull/2" })
		const rows = buildPullRequestListRows({
			groups: [["owner/repo", [first, second]]],
			status: "ready",
			error: null,
			filterText: "",
			loadedCount: 2,
			hasMore: false,
			isLoadingMore: false,
			compact: true,
		})

		expect(pullRequestListRowIndex(rows, second.url)).toBe(3)
		expect(pullRequestListVisualLineCount(rows)).toBe(4)
	})
})
