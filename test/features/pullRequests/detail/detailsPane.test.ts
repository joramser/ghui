import { describe, expect, test } from "bun:test"
import type { CheckItem, PullRequestComment, PullRequestItem } from "../../../../src/features/pullRequests/model/domain.ts"
import {
	bodyPreview,
	detailHeaderCommentCount,
	getDetailHeaderHeight,
	getDetailJunctionRows,
	getPreviewChecks,
	getScrollableDetailBodyHeight,
} from "../../../../src/features/pullRequests/detail/DetailsPane.tsx"
import { truncateConversationPath } from "../../../../src/features/pullRequests/comments/commentDisplay.tsx"
import { diffStatText } from "../../../../src/features/pullRequests/diffStatistics.ts"

const pullRequest = (body: string): PullRequestItem => ({
	repository: "owner/repo",
	author: "kitlangton",
	headRefOid: "abc123",
	headRefName: "feature/title",
	baseRefName: "main",
	defaultBranchName: "main",
	number: 1,
	title: "Title",
	body,
	labels: [],
	additions: 1,
	deletions: 1,
	changedFiles: 1,
	state: "open",
	reviewStatus: "none",
	checkStatus: "none",
	checkSummary: null,
	checks: [],
	autoMergeEnabled: false,
	detailLoaded: true,
	createdAt: new Date("2026-01-01T00:00:00Z"),
	updatedAt: new Date("2026-01-01T00:00:00Z"),
	closedAt: null,
	url: "https://github.com/owner/repo/pull/1",
})

describe("diffStatText", () => {
	test("uses the active spinner frame while details load", () => {
		expect(diffStatText({ ...pullRequest(""), detailLoaded: false }, "⠹")).toBe("⠹ Loading details")
	})
})

describe("truncateConversationPath", () => {
	test("preserves package and repository segments plus the filename", () => {
		expect(truncateConversationPath("packages/opencode/src/project/bootstrap-service.ts", 45)).toBe("packages/opencode/…/bootstrap-service.ts")
	})

	test("keeps useful trailing directories when they fit", () => {
		expect(truncateConversationPath("packages/opencode/src/project/bootstrap-service.ts", 48)).toBe("packages/opencode/…/project/bootstrap-service.ts")
	})

	test("keeps narrow paths inside the target width", () => {
		const truncated = truncateConversationPath("very-long-top-level-directory/src/file.ts", 12)
		expect(truncated).toHaveLength(12)
		expect(truncated).toBe("…src/file.ts")
	})
})

describe("bodyPreview markdown tables", () => {
	const lineText = (line: ReturnType<typeof bodyPreview>[number]) => line.segments.map((segment) => segment.text).join("")

	test("renders pipe tables without raw markdown separator rows", () => {
		const rows = bodyPreview("| Consumer | Sketch accommodation |\n|---|---|\n| `Session.Service.get` | **typed errors** |", 80, 10)
		const text = rows.map(lineText)

		expect(text[0]).toContain("Consumer")
		expect(text[0]).toContain("Sketch accommodation")
		expect(text[1]).toContain("─┼─")
		expect(text).not.toContain("|---|---|")
		expect(text.join("\n")).toContain("Session.Service.get")
		expect(text.join("\n")).not.toContain("`Session.Service.get`")
		expect(text.join("\n")).not.toContain("**typed errors**")
	})

	test("only parses tables with a separator row", () => {
		const rows = bodyPreview("A | B\nnot a table", 40, 10)
		expect(rows.map(lineText)).toEqual(["A | B", "not a table"])
	})

	test("can truncate table cells instead of wrapping them", () => {
		const rows = bodyPreview("| MCP Server Type | Instances | Process |\n|---|---|---|\n| zai-mcp-server node.exe (via npx) | 10x | cmd.exe -> node.exe |", 42, 10, {
			tableMode: "truncate",
		})
		const text = rows.map(lineText)

		expect(text.slice(0, 3)).toHaveLength(3)
		expect(text[0]).toContain("MCP Server …")
		expect(text[2]).toContain("zai-mcp-ser…")
		expect(text.join("\n")).not.toContain("node.exe (via npx)\n")
	})
})

const comments: readonly PullRequestComment[] = [
	{
		_tag: "comment",
		id: "comment-1",
		author: "kitlangton",
		body: "hello",
		createdAt: new Date("2026-01-01T01:00:00Z"),
		url: null,
	},
]

describe("detail pane junction rows", () => {
	test("keeps comments in the metadata row without adding dividers", () => {
		const pr = pullRequest("Line A\nLine B\nLine C")
		const headerDividerRow = 3

		expect(getDetailJunctionRows({ pullRequest: pr, paneWidth: 60, comments, commentsStatus: "ready" })).toEqual([headerDividerRow])
	})

	test("does not reserve comments space while loading or empty", () => {
		const pr = pullRequest("Line A\nLine B")
		const baseJunctionRows = getDetailJunctionRows({ pullRequest: pr, paneWidth: 60 })
		const baseBodyHeight = getScrollableDetailBodyHeight(pr, 58)

		expect(getDetailJunctionRows({ pullRequest: pr, paneWidth: 60, comments: [], commentsStatus: "loading" })).toEqual(baseJunctionRows)
		expect(getDetailJunctionRows({ pullRequest: pr, paneWidth: 60, comments: [], commentsStatus: "ready" })).toEqual(baseJunctionRows)
		expect(getScrollableDetailBodyHeight(pr, 58)).toBe(baseBodyHeight)
	})

	test("comment metadata does not grow header or body height", () => {
		const pr = pullRequest("Line A\nLine B")
		const baseHeaderHeight = getDetailHeaderHeight(pr, 60, true)
		const baseBodyHeight = getScrollableDetailBodyHeight(pr, 58)

		expect(getDetailHeaderHeight(pr, 60, true, comments, "ready")).toBe(baseHeaderHeight)
		expect(getScrollableDetailBodyHeight(pr, 58)).toBe(baseBodyHeight)
	})
})

test("preview checks prioritize failures before applying the cap and available height", () => {
	const passing: CheckItem[] = Array.from({ length: 10 }, (_, index) => ({ name: `pass-${index}`, status: "completed", conclusion: "success" }))
	const failing: CheckItem[] = ["failed-a", "failed-b", "failed-c"].map((name) => ({ name, status: "completed", conclusion: "failure" }))
	const pr = { ...pullRequest("Description"), checks: [...passing, ...failing] }
	const tall = getPreviewChecks(pr, 20)
	expect(tall?.checks.map((check) => check.name)).toEqual(["failed-a", "failed-b", "failed-c", "pass-0", "pass-1", "pass-2", "pass-3", "pass-4"])
	expect(tall?.totalChecks).toBe(13)
	const short = getPreviewChecks(pr, 3)
	expect(short?.checks.map((check) => check.name)).toEqual(["failed-a", "failed-b"])
	expect(short?.height).toBe(2)
})

test("detailHeaderCommentCount keeps cached comment count during background refreshes", () => {
	const pr = {
		...pullRequest("Description"),
		inbox: { assignees: [], reviewers: [], direct: false, feedback: "yes" as const, commentCount: 5 },
	}
	expect(detailHeaderCommentCount(pr, [], "idle", false)).toBe(5)
	expect(detailHeaderCommentCount(pr, [], "loading", false)).toBe(5)
	expect(detailHeaderCommentCount(pr, comments, "loading", true)).toBe(1)
	expect(detailHeaderCommentCount(pr, comments, "error", true)).toBe(1)
	expect(detailHeaderCommentCount(pr, comments, "ready", false)).toBe(1)
})
