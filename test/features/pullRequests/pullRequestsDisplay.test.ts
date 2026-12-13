import { describe, expect, test } from "bun:test"
import type { PullRequestItem, ReviewStatus } from "../../../src/features/pullRequests/model/domain.js"
import { colors } from "../../../src/preferences/colors.js"
import {
	groupAuthored,
	groupAssignments,
	failingCheckNames,
	pullRequestMetadataText,
	pullRequestRowDisplay,
	pullRequestStatusTokens,
	reviewIcon,
	reviewLabel,
} from "../../../src/features/pullRequests/presentation.js"

const open: PullRequestItem = {
	repository: "owner/repo",
	author: "kit",
	headRefOid: "deadbeef",
	headRefName: "feature/thing",
	baseRefName: "main",
	defaultBranchName: "main",
	number: 42,
	title: "feat: thing",
	body: "",
	labels: [],
	additions: 0,
	deletions: 0,
	changedFiles: 1,
	state: "open",
	reviewStatus: "approved",
	checkStatus: "passing",
	checkSummary: "checks 5/5",
	checks: [],
	autoMergeEnabled: false,
	detailLoaded: true,
	createdAt: new Date("2026-01-01"),
	updatedAt: new Date("2026-01-01"),
	closedAt: null,
	url: "https://github.com/owner/repo/pull/42",
}

describe("pullRequestRowDisplay", () => {
	test("open + selected uses selectedText/accent", () => {
		const display = pullRequestRowDisplay(open, true)
		expect(display.rowFg).toBe(colors.selectedText)
		expect(display.numberFg).toBe(colors.accent)
		expect(display.checkText).toBe("✓")
		expect(display.badge).toBeNull()
	})

	test("open + unselected uses default text/count", () => {
		const display = pullRequestRowDisplay(open, false)
		expect(display.rowFg).toBe(colors.text)
		expect(display.numberFg).toBe(colors.count)
		expect(display.badge).toBeNull()
	})

	test("draft PRs mute the icon and PR number while keeping the title undimmed and omitting a row badge", () => {
		const unselected = pullRequestRowDisplay({ ...open, reviewStatus: "draft" }, false)
		expect(unselected.indicatorFg).toBe(colors.status.draft)
		expect(unselected.rowFg).toBe(colors.text)
		expect(unselected.numberFg).toBe(colors.muted)
		expect(unselected.badge).toBeNull()

		const selected = pullRequestRowDisplay({ ...open, reviewStatus: "draft" }, true)
		expect(selected.rowFg).toBe(colors.selectedText)
		expect(selected.numberFg).toBe(colors.muted)
		expect(selected.badge).toBeNull()
	})

	test("merged → check icon and passing color", () => {
		const display = pullRequestRowDisplay({ ...open, state: "merged" }, false)
		expect(display.checkText).toBe("✓")
		expect(display.checkFg).toBe(colors.status.passing)
		expect(display.indicatorFg).toBe(colors.status.passing)
		expect(display.rowFg).toBe(colors.muted)
	})

	test("closed → check icon and muted", () => {
		const display = pullRequestRowDisplay({ ...open, state: "closed" }, false)
		expect(display.checkText).toBe("✓")
		expect(display.checkFg).toBe(colors.muted)
		expect(display.indicatorFg).toBe(colors.muted)
	})

	test("autoMergeEnabled preserves review status color and adds an auto badge", () => {
		const display = pullRequestRowDisplay({ ...open, autoMergeEnabled: true }, false)
		expect(display.indicatorFg).toBe(colors.status.approved)
		expect(display.badge).toEqual({ text: "auto", fg: colors.accent })
	})

	test.each([
		["passing", "✓"],
		["failing", "×"],
		["pending", "◐"],
		["none", "−"],
	] as const)("check status %s → %s once detail loaded", (checkStatus, icon) => {
		const display = pullRequestRowDisplay({ ...open, checkStatus }, false)
		expect(display.checkText).toBe(icon)
	})

	test("open PR without detail hydrated shows the unknown-state dot", () => {
		const display = pullRequestRowDisplay({ ...open, detailLoaded: false, checkStatus: "none" }, false)
		expect(display.checkText).toBe("·")
		expect(display.checkFg).toBe(colors.muted)
	})

	test("merged PR ignores detailLoaded — always passing icon", () => {
		const display = pullRequestRowDisplay({ ...open, state: "merged", detailLoaded: false }, false)
		expect(display.checkText).toBe("✓")
	})
})

describe("reviewIcon", () => {
	test("merged → ✓", () => {
		expect(reviewIcon({ ...open, state: "merged" })).toBe("✓")
	})

	test("closed → ×", () => {
		expect(reviewIcon({ ...open, state: "closed" })).toBe("×")
	})

	test("autoMergeEnabled preserves the underlying review icon", () => {
		expect(reviewIcon({ ...open, reviewStatus: "approved", autoMergeEnabled: true })).toBe("✓")
		expect(reviewIcon({ ...open, reviewStatus: "review", autoMergeEnabled: true })).toBe("●")
	})

	test.each<[ReviewStatus, string]>([
		["draft", "○"],
		["approved", "✓"],
		["changes", "!"],
		["review", "●"],
		["none", "●"],
	])("review status %s → %s", (status, icon) => {
		expect(reviewIcon({ ...open, reviewStatus: status })).toBe(icon)
	})
})

describe("pullRequestStatusTokens", () => {
	test("reports review status and auto-merge together for open PRs", () => {
		expect(pullRequestStatusTokens({ ...open, reviewStatus: "approved", autoMergeEnabled: true }).map((token) => token.text)).toEqual(["approved", "auto-merge"])
		expect(pullRequestStatusTokens({ ...open, reviewStatus: "draft", autoMergeEnabled: false }).map((token) => token.text)).toEqual(["draft"])
		expect(pullRequestStatusTokens({ ...open, reviewStatus: "none", autoMergeEnabled: false })).toEqual([])
	})

	test("reports merged and closed states without review tokens", () => {
		expect(pullRequestStatusTokens({ ...open, state: "merged", autoMergeEnabled: true }).map((token) => token.text)).toEqual(["merged"])
		expect(pullRequestStatusTokens({ ...open, state: "closed" }).map((token) => token.text)).toEqual(["closed"])
	})
})

describe("reviewLabel", () => {
	test.each<[ReviewStatus, string | null]>([
		["draft", "draft"],
		["approved", "approved"],
		["changes", "changes"],
		["review", "review"],
		["none", null],
	])("review status %s → %s", (status, label) => {
		expect(reviewLabel({ ...open, reviewStatus: status })).toBe(label)
	})
})

describe("pullRequestMetadataText", () => {
	test("includes named failing checks when copying metadata", () => {
		const metadata = pullRequestMetadataText({
			...open,
			checkStatus: "failing",
			checkSummary: "checks 2/4",
			checks: [
				{ name: "lint", status: "completed", conclusion: "success" },
				{ name: "test", status: "completed", conclusion: "failure" },
				{ name: "build", status: "completed", conclusion: "timed_out" },
				{ name: "docs", status: "completed", conclusion: "skipped" },
			],
		})

		expect(metadata).toContain("checks 2/4")
		expect(metadata).toContain("branch: feature/thing")
		expect(metadata).toContain("failing checks: test, build")
	})

	test("omits failing check line when checks are passing", () => {
		expect(pullRequestMetadataText(open)).not.toContain("failing checks:")
	})
})

describe("failingCheckNames", () => {
	test("treats failure, cancelled, and timed out conclusions as failing", () => {
		expect(
			failingCheckNames({
				...open,
				checks: [
					{ name: "fail", status: "completed", conclusion: "failure" },
					{ name: "cancelled", status: "completed", conclusion: "cancelled" },
					{ name: "timeout", status: "completed", conclusion: "timed_out" },
					{ name: "pending", status: "in_progress", conclusion: null },
				],
			}),
		).toEqual(["fail", "cancelled", "timeout"])
	})
})

describe("personal queues", () => {
	test("uses local creation dates even when older PRs have recent activity", () => {
		const now = new Date(2026, 0, 8, 0, 1)
		const items = [8, 7, 2, 1, 0].map((days) => ({ ...open, createdAt: new Date(2026, 0, 8 - days, days ? 23 : 0), updatedAt: now, number: days }))
		expect(groupAuthored(items, now).map(([label, group]) => [label, group.map((pr) => pr.number)])).toEqual([
			["Today", [0]],
			["Yesterday", [1]],
			["This week", [7, 2]],
			["More than 7 days", [8]],
		])
	})
	test("direct comes before a more recently updated team request", () => {
		const items = [false, true].map((direct) => ({ ...open, inbox: { direct, assignees: [], reviewers: ["owner/team"], feedback: "none" as const } }))
		expect(groupAssignments(items).map(([label, group]) => [label, group[0]?.inbox?.direct])).toEqual([
			["Direct", true],
			["Team requests", false],
		])
	})
})
