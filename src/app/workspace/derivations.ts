import type { ComponentProps } from "react"
import type { LoadStatus, PullRequestComment, PullRequestItem } from "../../features/pullRequests/model/domain.js"
import {
	type DetailCommentsStatus,
	getDetailChecksHeight,
	getDetailHeaderHeight,
	getDetailJunctionRows,
	getPreviewChecks,
	getScrollableDetailBodyHeight,
} from "../../features/pullRequests/detail/DetailsPane.js"
import { type PullRequestGroups, type PullRequestListRow, pullRequestListVisualLineCount, type PullRequestList } from "../../features/pullRequests/PullRequestList.js"
import { workspaceTabSeparatorColumns, type WorkspaceTabCounts } from "./WorkspaceTabs.js"
import type { WorkspaceTab } from "./tabs.js"

export interface WorkspaceDerivationsInput {
	readonly contentWidth: number
	readonly isWideLayout: boolean
	readonly rightPaneWidth: number
	readonly rightContentWidth: number
	readonly fullscreenContentWidth: number
	readonly wideBodyHeight: number
	readonly dividerJunctionAt: number
	readonly showWorkspaceTabs: boolean
	readonly detailFullView: boolean
	readonly diffFullView: boolean
	readonly runsFullView: boolean
	readonly commentsViewActive: boolean
	readonly workspaceTabCounts: WorkspaceTabCounts
	readonly workspaceTabSurfaces: readonly WorkspaceTab[]
	readonly selectedPullRequest: PullRequestItem | null
	readonly selectedComments: readonly PullRequestComment[]
	readonly selectedCommentsStatus: DetailCommentsStatus
	readonly isSelectedPullRequestDetailLoading: boolean
	readonly pullRequestStatus: LoadStatus
	readonly pullRequestError: string | null
	readonly showInlinePullRequestAuthor: boolean
	readonly mergeQueueMode?: boolean
	readonly username?: string | null
	readonly pullRequestListRows: readonly PullRequestListRow[]
	readonly visibleGroups: PullRequestGroups
	readonly pullRequestLoadMoreSlotAvailable: boolean
	readonly isLoadingMorePullRequests: boolean
	readonly loadedPullRequestCount: number
	readonly loadingIndicator: string
	readonly visibleFilterText: string
	readonly selectPullRequestByUrl: (url: string) => void
	readonly loadMoreSelected: boolean
	readonly onSelectLoadMore: () => void
	// Column index of the vertical divider between the docked diff file panel
	// and the diff pane; null when the panel is hidden.
	readonly diffFilePanelDividerColumn: number | null
}

export interface WorkspaceDerivations {
	readonly fullscreenDetailHeaderHeight: number
	readonly fullscreenDetailBodyScrollable: boolean
	readonly wideDetailHeaderHeight: number
	readonly wideDetailBodyScrollable: boolean
	readonly widePreviewChecks: ReturnType<typeof getPreviewChecks>
	readonly narrowPullRequestListHeight: number
	readonly narrowDetailsPaneHeight: number
	readonly narrowPreviewBodyHeight: number
	readonly narrowPreviewScrollable: boolean
	readonly widePullRequestListHeight: number
	readonly narrowPullRequestRowsHeight: number
	readonly widePullRequestListNeedsScroll: boolean
	readonly narrowPullRequestListNeedsScroll: boolean
	readonly detailJunctions: readonly number[]
	readonly prListProps: Omit<ComponentProps<typeof PullRequestList>, "contentWidth">
	readonly showWideSplit: boolean
	readonly showPaneSplit: boolean
	readonly filterPlaceholder: string
	readonly workspaceTabJunctions: readonly number[]
	readonly workspaceTopDividerJunctions: readonly { readonly at: number; readonly char: string }[]
	readonly workspaceTabsDividerJunctions: readonly { readonly at: number; readonly char: string }[]
	readonly preFooterDividerJunctions: readonly { readonly at: number; readonly char: string }[]
	readonly diffFilePanelDividerColumn: number | null
}

export const computeWorkspaceDerivations = (input: WorkspaceDerivationsInput): WorkspaceDerivations => {
	const {
		contentWidth,
		isWideLayout,
		rightPaneWidth,
		rightContentWidth,
		fullscreenContentWidth,
		wideBodyHeight,
		dividerJunctionAt,
		showWorkspaceTabs,
		detailFullView,
		diffFullView,
		runsFullView,
		commentsViewActive,
		workspaceTabCounts,
		workspaceTabSurfaces,
		selectedPullRequest,
		selectedComments,
		selectedCommentsStatus,
		isSelectedPullRequestDetailLoading,
		pullRequestStatus,
		pullRequestError,
		showInlinePullRequestAuthor,
		mergeQueueMode = false,
		username = null,
		pullRequestListRows,
		visibleGroups,
		pullRequestLoadMoreSlotAvailable,
		isLoadingMorePullRequests,
		loadedPullRequestCount,
		loadingIndicator,
		visibleFilterText,
		selectPullRequestByUrl,
		loadMoreSelected,
		onSelectLoadMore,
		diffFilePanelDividerColumn,
	} = input

	const fullscreenDetailHeaderHeight = getDetailHeaderHeight(detailFullView ? selectedPullRequest : null, contentWidth, false, selectedComments, selectedCommentsStatus)
	const fullscreenDetailBodyViewportHeight = Math.max(1, wideBodyHeight - fullscreenDetailHeaderHeight)
	const fullscreenDetailChecksHeight = detailFullView ? getDetailChecksHeight(selectedPullRequest) : 0
	const fullscreenDetailBodyHeight =
		getScrollableDetailBodyHeight(detailFullView ? selectedPullRequest : null, fullscreenContentWidth) + (fullscreenDetailChecksHeight > 0 ? 1 + fullscreenDetailChecksHeight : 0)
	const fullscreenDetailBodyScrollable = fullscreenDetailBodyHeight > fullscreenDetailBodyViewportHeight
	const wideDetailHeaderHeight = getDetailHeaderHeight(selectedPullRequest, rightPaneWidth)
	const widePreviewChecks = getPreviewChecks(selectedPullRequest, wideBodyHeight - wideDetailHeaderHeight)
	const wideDetailBodyViewportHeight = Math.max(1, wideBodyHeight - wideDetailHeaderHeight - (widePreviewChecks?.height ?? 0))
	const wideDetailBodyHeight = getScrollableDetailBodyHeight(selectedPullRequest, rightContentWidth)
	const wideDetailBodyScrollable = wideDetailBodyHeight > wideDetailBodyViewportHeight
	const narrowPullRequestListHeight = Math.max(1, Math.ceil((wideBodyHeight - 1) / 2))
	const narrowDetailsPaneHeight = Math.max(1, wideBodyHeight - narrowPullRequestListHeight - 1)
	const narrowPreviewHeaderHeight = getDetailHeaderHeight(selectedPullRequest, contentWidth, false, selectedComments, selectedCommentsStatus)
	const narrowPreviewBodyHeight = Math.max(1, narrowDetailsPaneHeight - narrowPreviewHeaderHeight)
	const narrowPreviewScrollable = narrowPreviewHeaderHeight + getScrollableDetailBodyHeight(selectedPullRequest, fullscreenContentWidth) > narrowDetailsPaneHeight
	const widePullRequestListHeight = Math.max(1, wideBodyHeight)
	const narrowPullRequestRowsHeight = Math.max(1, narrowPullRequestListHeight)
	const pullRequestVisualLineCount = pullRequestListVisualLineCount(pullRequestListRows)
	const widePullRequestListNeedsScroll = pullRequestStatus === "ready" && pullRequestVisualLineCount > widePullRequestListHeight
	const narrowPullRequestListNeedsScroll = pullRequestStatus === "ready" && pullRequestVisualLineCount > narrowPullRequestRowsHeight
	const detailJunctions = isSelectedPullRequestDetailLoading
		? []
		: [
				...getDetailJunctionRows({
					pullRequest: selectedPullRequest,
					paneWidth: rightPaneWidth,
					comments: selectedComments,
					commentsStatus: selectedCommentsStatus,
				}),
				...(widePreviewChecks?.showDivider ? [wideBodyHeight - widePreviewChecks.height] : []),
			]

	const prListProps = {
		groups: visibleGroups,
		selectedUrl: selectedPullRequest?.url ?? null,
		loadMoreSelected,
		status: pullRequestStatus,
		error: pullRequestError,
		filterText: visibleFilterText,
		loadedCount: loadedPullRequestCount,
		hasMore: pullRequestLoadMoreSlotAvailable,
		isLoadingMore: isLoadingMorePullRequests,
		loadingIndicator,
		onSelectPullRequest: selectPullRequestByUrl,
		onSelectLoadMore,
		showTitle: false,
		showRepositoryGroups: true,
		compact: true,
		showInlineAuthor: showInlinePullRequestAuthor,
		mergeQueueMode,
		username,
	} as const
	const showWideSplit = isWideLayout && !detailFullView && !diffFullView && !runsFullView && !commentsViewActive
	const showPaneSplit = showWideSplit
	const filterPlaceholder = "filter pull requests"
	const workspaceTabJunctions = workspaceTabSeparatorColumns(workspaceTabCounts, workspaceTabSurfaces)
	const workspaceTopDividerJunctions = [
		...(showWorkspaceTabs ? workspaceTabJunctions.map((at) => ({ at, char: "┬" })) : []),
		...(diffFilePanelDividerColumn !== null ? [{ at: diffFilePanelDividerColumn, char: "┬" }] : []),
	]
	const workspaceTabsDividerJunctions = showWorkspaceTabs
		? [
				...workspaceTabJunctions.map((at) => ({ at, char: showPaneSplit && at === dividerJunctionAt ? "┼" : "┴" })),
				...(showPaneSplit && !workspaceTabJunctions.includes(dividerJunctionAt) ? [{ at: dividerJunctionAt, char: "┬" }] : []),
			]
		: []
	const preFooterDividerJunctions = [
		...(showPaneSplit ? [{ at: dividerJunctionAt, char: "┴" }] : []),
		...(diffFilePanelDividerColumn !== null ? [{ at: diffFilePanelDividerColumn, char: "┴" }] : []),
	]

	return {
		fullscreenDetailHeaderHeight,
		fullscreenDetailBodyScrollable,
		wideDetailHeaderHeight,
		wideDetailBodyScrollable,
		widePreviewChecks,
		narrowPullRequestListHeight,
		narrowDetailsPaneHeight,
		narrowPreviewBodyHeight,
		narrowPreviewScrollable,
		widePullRequestListHeight,
		narrowPullRequestRowsHeight,
		widePullRequestListNeedsScroll,
		narrowPullRequestListNeedsScroll,
		detailJunctions,
		prListProps,
		showWideSplit,
		showPaneSplit,
		filterPlaceholder,
		workspaceTabJunctions,
		workspaceTopDividerJunctions,
		workspaceTabsDividerJunctions,
		preFooterDividerJunctions,
		diffFilePanelDividerColumn,
	}
}
