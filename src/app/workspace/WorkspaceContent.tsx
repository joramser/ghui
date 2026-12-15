import type { ScrollBoxRenderable } from "@opentui/core"
import type { RefObject } from "react"
import type { DiffCommentSide, PullRequestComment, PullRequestItem, PullRequestReviewComment } from "../../features/pullRequests/model/domain.js"
import type { ThemeId } from "../../preferences/colors.js"
import type { DetailCommentsStatus } from "../../features/pullRequests/detail/DetailsPane.js"
import type { StatusPaneContent } from "../../ui/statusPane.js"
import type { DiffView, PullRequestDiffState, StackedDiffCommentAnchor, StackedDiffFilePatch } from "../../features/pullRequests/diff/diff.js"
import type { DiffWhitespaceMode } from "../../preferences/diffWhitespaceMode.js"
import type { DiffFilePanelBundle } from "../../features/pullRequests/diff/DiffFilePanel.js"
import type { OrderedComment } from "../../features/pullRequests/comments/CommentsPane.js"
import type { CommentLoadState } from "../../features/pullRequests/comments/loadState.js"
import type { WorkspaceLayout } from "./layout.js"
import type { WorkspaceDerivations } from "./derivations.js"
import { PullRequestSurface } from "../../features/pullRequests/PullRequestSurface.js"
import type { RunsViewModel } from "../../features/pullRequests/runs/useRunsView.js"

export interface WorkspaceContentProps {
	readonly showScrollbars: boolean
	readonly commentsViewActive: boolean
	readonly diffFullView: boolean
	readonly runsView: RunsViewModel
	readonly detailFullView: boolean
	readonly layout: WorkspaceLayout
	readonly derivations: WorkspaceDerivations
	readonly selectedPullRequest: PullRequestItem | null
	readonly selectedComments: readonly PullRequestComment[]
	readonly selectedCommentsStatus: DetailCommentsStatus
	readonly selectedCommentsLoadState: CommentLoadState
	readonly detailPlaceholderContent: StatusPaneContent
	readonly isSelectedPullRequestDetailLoading: boolean
	readonly isSelectedPullRequestDetailError: boolean
	readonly selectedPullRequestDetailError: string | null
	readonly commentsViewSelection: number
	readonly orderedComments: readonly OrderedComment[]
	readonly selectedCommentSubject: PullRequestItem | null
	readonly displayedDiffState: PullRequestDiffState | undefined
	readonly stackedDiffFiles: readonly StackedDiffFilePatch[]
	readonly diffScrollTop: number
	readonly effectiveDiffRenderView: DiffView
	readonly diffWhitespaceMode: DiffWhitespaceMode
	readonly selectedDiffCommentAnchor: StackedDiffCommentAnchor | null
	readonly selectedDiffCommentLabel: string | null
	readonly selectedDiffCommentThread: readonly PullRequestReviewComment[]
	readonly selectDiffCommentLine: (renderLine: number, side: DiffCommentSide | null) => void
	readonly selectedDiffCommentRangeAnchors: readonly StackedDiffCommentAnchor[]
	readonly diffCommentThreadAnchors: readonly StackedDiffCommentAnchor[]
	readonly loadingIndicator: string
	readonly themeId: ThemeId
	readonly systemThemeGeneration: number
	readonly scrollRefs: {
		readonly prListScrollRef: RefObject<ScrollBoxRenderable | null>
		readonly detailScrollRef: RefObject<ScrollBoxRenderable | null>
		readonly detailPreviewScrollRef: RefObject<ScrollBoxRenderable | null>
		readonly diffScrollRef: RefObject<ScrollBoxRenderable | null>
	}
	readonly openInlineLink: (url: string) => void
	readonly diffFilePanel: DiffFilePanelBundle
}

export const WorkspaceContent = (props: WorkspaceContentProps) => {
	const { commentsViewActive, diffFullView, detailFullView, layout, derivations } = props
	return (
		<PullRequestSurface
			showScrollbars={props.showScrollbars}
			isWideLayout={layout.isWideLayout}
			contentWidth={layout.contentWidth}
			leftPaneWidth={layout.leftPaneWidth}
			rightPaneWidth={layout.rightPaneWidth}
			leftContentWidth={layout.leftContentWidth}
			rightContentWidth={layout.rightContentWidth}
			fullscreenContentWidth={layout.fullscreenContentWidth}
			sectionPadding={layout.sectionPadding}
			wideBodyHeight={layout.wideBodyHeight}
			wideDetailHeaderHeight={derivations.wideDetailHeaderHeight}
			wideDetailBodyScrollable={derivations.wideDetailBodyScrollable}
			widePreviewChecks={derivations.widePreviewChecks}
			wideDetailLines={layout.wideDetailLines}
			fullscreenDetailHeaderHeight={derivations.fullscreenDetailHeaderHeight}
			fullscreenDetailBodyScrollable={derivations.fullscreenDetailBodyScrollable}
			fullscreenBodyLines={layout.fullscreenBodyLines}
			widePullRequestListHeight={derivations.widePullRequestListHeight}
			widePullRequestListNeedsScroll={derivations.widePullRequestListNeedsScroll}
			narrowPullRequestListHeight={derivations.narrowPullRequestListHeight}
			narrowPullRequestRowsHeight={derivations.narrowPullRequestRowsHeight}
			narrowPullRequestListNeedsScroll={derivations.narrowPullRequestListNeedsScroll}
			narrowDetailsPaneHeight={derivations.narrowDetailsPaneHeight}
			narrowPreviewBodyHeight={derivations.narrowPreviewBodyHeight}
			narrowPreviewScrollable={derivations.narrowPreviewScrollable}
			activeFilterLabel={null}
			detailJunctions={derivations.detailJunctions}
			prListProps={derivations.prListProps}
			selectedPullRequest={props.selectedPullRequest}
			selectedComments={props.selectedComments}
			selectedCommentsStatus={props.selectedCommentsStatus}
			selectedCommentsLoadState={props.selectedCommentsLoadState}
			detailPlaceholderContent={props.detailPlaceholderContent}
			isSelectedPullRequestDetailLoading={props.isSelectedPullRequestDetailLoading}
			isSelectedPullRequestDetailError={props.isSelectedPullRequestDetailError}
			selectedPullRequestDetailError={props.selectedPullRequestDetailError}
			commentsViewActive={commentsViewActive}
			commentsViewSelection={props.commentsViewSelection}
			orderedComments={props.orderedComments}
			commentSubject={props.selectedCommentSubject}
			diffFullView={diffFullView}
			runsView={props.runsView}
			displayedDiffState={props.displayedDiffState}
			stackedDiffFiles={props.stackedDiffFiles}
			diffScrollTop={props.diffScrollTop}
			effectiveDiffRenderView={props.effectiveDiffRenderView}
			diffWhitespaceMode={props.diffWhitespaceMode}
			selectedDiffCommentAnchor={props.selectedDiffCommentAnchor}
			selectedDiffCommentLabel={props.selectedDiffCommentLabel}
			selectedDiffCommentThread={props.selectedDiffCommentThread}
			selectDiffCommentLine={props.selectDiffCommentLine}
			selectedDiffCommentRangeAnchors={props.selectedDiffCommentRangeAnchors}
			diffCommentThreadAnchors={props.diffCommentThreadAnchors}
			detailFullView={detailFullView}
			loadingIndicator={props.loadingIndicator}
			themeId={props.themeId}
			systemThemeGeneration={props.systemThemeGeneration}
			prListScrollRef={props.scrollRefs.prListScrollRef}
			detailScrollRef={props.scrollRefs.detailScrollRef}
			detailPreviewScrollRef={props.scrollRefs.detailPreviewScrollRef}
			diffScrollRef={props.scrollRefs.diffScrollRef}
			onLinkOpen={props.openInlineLink}
			diffFilePanel={props.diffFilePanel}
		/>
	)
}
