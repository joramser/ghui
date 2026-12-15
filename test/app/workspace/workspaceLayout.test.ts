import { describe, expect, it } from "bun:test"
import type { PullRequestItem } from "../../../src/features/pullRequests/model/domain.js"
import { computeWorkspaceDerivations } from "../../../src/app/workspace/derivations.js"
import { computeLayout, diffFilePanelWidthFor, isTerminalTooSmall } from "../../../src/app/workspace/layout.js"

const noPanel = { showDiffFilePanel: false, diffFilePanelWidth: 0 } as const

describe("isTerminalTooSmall", () => {
	it("supports the 60x16 boundary", () => {
		expect(isTerminalTooSmall(60, 16)).toBe(false)
	})

	it("rejects a terminal below either minimum", () => {
		expect(isTerminalTooSmall(59, 16)).toBe(true)
		expect(isTerminalTooSmall(60, 15)).toBe(true)
	})
})

describe("computeLayout", () => {
	it("treats terminals < 100 cols as narrow (single pane)", () => {
		const layout = computeLayout({ terminalWidth: 80, terminalHeight: 40, showWorkspaceTabs: true, ...noPanel })
		expect(layout.isWideLayout).toBe(false)
		expect(layout.leftPaneWidth).toBe(layout.contentWidth)
		expect(layout.rightPaneWidth).toBe(layout.contentWidth)
	})

	it("splits at 100 cols exactly", () => {
		const layout = computeLayout({ terminalWidth: 100, terminalHeight: 40, showWorkspaceTabs: true, ...noPanel })
		expect(layout.isWideLayout).toBe(true)
		expect(layout.leftPaneWidth + layout.rightPaneWidth + layout.splitGap).toBe(100)
	})

	it("honours minimum pane widths under squeeze", () => {
		const layout = computeLayout({ terminalWidth: 100, terminalHeight: 40, showWorkspaceTabs: true, ...noPanel })
		expect(layout.leftPaneWidth).toBeGreaterThanOrEqual(44)
		expect(layout.rightPaneWidth).toBeGreaterThanOrEqual(28)
	})

	it("subtracts 5 chrome rows with workspace tabs and 3 without", () => {
		const tabbed = computeLayout({ terminalWidth: 120, terminalHeight: 40, showWorkspaceTabs: true, ...noPanel })
		const untabbed = computeLayout({ terminalWidth: 120, terminalHeight: 40, showWorkspaceTabs: false, ...noPanel })
		expect(tabbed.wideBodyHeight).toBe(35)
		expect(untabbed.wideBodyHeight).toBe(37)
		expect(untabbed.wideBodyHeight).toBe(tabbed.wideBodyHeight + 2)
	})

	it("dividerJunctionAt tracks the left pane width", () => {
		const layout = computeLayout({ terminalWidth: 120, terminalHeight: 40, showWorkspaceTabs: true, ...noPanel })
		expect(layout.dividerJunctionAt).toBe(layout.leftPaneWidth)
	})

	it("clamps fullscreenContentWidth to >= 24 even on tiny terminals", () => {
		const layout = computeLayout({ terminalWidth: 10, terminalHeight: 10, showWorkspaceTabs: false, ...noPanel })
		expect(layout.fullscreenContentWidth).toBeGreaterThanOrEqual(24)
		expect(layout.wideBodyHeight).toBeGreaterThanOrEqual(8)
	})

	it("subtracts the diff file panel + divider from the diff pane width", () => {
		const off = computeLayout({ terminalWidth: 150, terminalHeight: 40, showWorkspaceTabs: false, showDiffFilePanel: false, diffFilePanelWidth: 30 })
		const on = computeLayout({ terminalWidth: 150, terminalHeight: 40, showWorkspaceTabs: false, showDiffFilePanel: true, diffFilePanelWidth: 30 })
		expect(off.diffFilePanelEffectiveWidth).toBe(0)
		expect(off.diffPaneWidth).toBe(150)
		expect(on.diffFilePanelEffectiveWidth).toBe(30)
		// 150 (terminal) − 30 (panel) − 1 (divider) = 119
		expect(on.diffPaneWidth).toBe(119)
	})

	it("clamps the panel width so the diff keeps at least 60 cols", () => {
		const tight = computeLayout({ terminalWidth: 80, terminalHeight: 40, showWorkspaceTabs: false, showDiffFilePanel: true, diffFilePanelWidth: 40 })
		expect(tight.diffPaneWidth).toBeGreaterThanOrEqual(60)
		expect(tight.diffFilePanelEffectiveWidth + 1 + tight.diffPaneWidth).toBeLessThanOrEqual(tight.contentWidth)
	})
})

describe("diffFilePanelWidthFor", () => {
	it("clamps below the lower bound", () => {
		expect(diffFilePanelWidthFor(80)).toBe(28)
		expect(diffFilePanelWidthFor(120)).toBe(28)
	})

	it("scales linearly between the bounds", () => {
		expect(diffFilePanelWidthFor(150)).toBe(33)
		expect(diffFilePanelWidthFor(200)).toBe(44)
		expect(diffFilePanelWidthFor(250)).toBe(55)
	})

	it("clamps above the upper bound", () => {
		expect(diffFilePanelWidthFor(300)).toBe(60)
		expect(diffFilePanelWidthFor(500)).toBe(60)
	})
})

describe("computeWorkspaceDerivations detailFullView", () => {
	it("excludes checks from the fixed header and counts them in scrollable detail content", () => {
		const layout = computeLayout({ terminalWidth: 120, terminalHeight: 24, showWorkspaceTabs: true, ...noPanel })
		const prWithManyChecks: PullRequestItem = {
			repository: "owner/repo",
			author: "kitlangton",
			headRefOid: "abc123",
			headRefName: "feature/checks",
			baseRefName: "main",
			defaultBranchName: "main",
			number: 1,
			title: "PR with many checks",
			body: "Short description",
			labels: [],
			additions: 1,
			deletions: 1,
			changedFiles: 1,
			state: "open",
			reviewStatus: "none",
			checkStatus: "passing",
			checkSummary: "40/40",
			checks: Array.from({ length: 40 }, (_, index) => ({
				name: `check-${index}`,
				status: "completed",
				conclusion: "success",
			})),
			autoMergeEnabled: false,
			detailLoaded: true,
			createdAt: new Date("2026-01-01T00:00:00Z"),
			updatedAt: new Date("2026-01-01T00:00:00Z"),
			closedAt: null,
			url: "https://github.com/owner/repo/pull/1",
		}
		const prWithoutChecks: PullRequestItem = { ...prWithManyChecks, checkStatus: "none", checkSummary: null, checks: [] }

		const baseInput = {
			contentWidth: layout.contentWidth,
			isWideLayout: layout.isWideLayout,
			rightPaneWidth: layout.rightPaneWidth,
			rightContentWidth: layout.rightContentWidth,
			fullscreenContentWidth: layout.fullscreenContentWidth,
			wideBodyHeight: layout.wideBodyHeight,
			dividerJunctionAt: layout.dividerJunctionAt,
			showWorkspaceTabs: true,
			detailFullView: true,
			diffFullView: false,
			runsFullView: false,
			commentsViewActive: false,
			workspaceTabCounts: { authored: 1, assigned: 0 },
			workspaceTabSurfaces: ["authored"] as const,
			selectedComments: [],
			selectedCommentsStatus: "idle" as const,
			isSelectedPullRequestDetailLoading: false,
			pullRequestStatus: "ready" as const,
			pullRequestError: null,
			showInlinePullRequestAuthor: true,
			pullRequestListRows: [],
			visibleGroups: [],
			pullRequestLoadMoreSlotAvailable: false,
			isLoadingMorePullRequests: false,
			loadedPullRequestCount: 1,
			loadingIndicator: "⠋",
			visibleFilterText: "",
			selectPullRequestByUrl: () => {},
			loadMoreSelected: false,
			onSelectLoadMore: () => {},
			diffFilePanelDividerColumn: null,
		}

		const withMany = computeWorkspaceDerivations({ ...baseInput, selectedPullRequest: prWithManyChecks })
		const withNone = computeWorkspaceDerivations({ ...baseInput, selectedPullRequest: prWithoutChecks })

		expect(withMany.fullscreenDetailHeaderHeight).toBe(withNone.fullscreenDetailHeaderHeight)
		expect(withNone.fullscreenDetailBodyScrollable).toBe(false)
		expect(withMany.fullscreenDetailBodyScrollable).toBe(true)
	})
})
