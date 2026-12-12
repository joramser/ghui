import type { ScrollBoxRenderable, DiffRenderable } from "@opentui/core"
import type { MutableRefObject } from "react"
import type { DiffCommentSide, PullRequestComment, PullRequestItem, PullRequestReviewComment } from "../domain.js"
import type { ThemeId } from "../ui/colors.js"
import type { DetailCommentsStatus, DetailPlaceholderContent } from "../ui/DetailsPane.js"
import type { DiffFilePatch, DiffView, DiffWhitespaceMode, DiffWrapMode, PullRequestDiffState, StackedDiffCommentAnchor, StackedDiffFilePatch } from "../ui/diff.js"
import type { ChangedFileSearchResult } from "../ui/modals/shared.js"
import type { OrderedComment } from "../ui/CommentsPane.js"
import type { CommentLoadState } from "../ui/comments/loadState.js"
import type { WorkspaceLayout } from "../workspace/layout.js"
import type { WorkspaceDerivations } from "../workspace/derivations.js"
import { PullRequestSurface } from "./PullRequestSurface.js"
import type { RunsViewModel } from "../hooks/useRunsView.js"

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
	readonly detailPlaceholderContent: DetailPlaceholderContent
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
	readonly diffWrapMode: DiffWrapMode
	readonly selectedDiffCommentAnchor: StackedDiffCommentAnchor | null
	readonly selectedDiffCommentLabel: string | null
	readonly selectedDiffCommentThread: readonly PullRequestReviewComment[]
	readonly selectDiffCommentLine: (renderLine: number, side: DiffCommentSide | null) => void
	readonly setDiffRenderableRef: (index: number, diff: DiffRenderable | null) => void
	readonly loadingIndicator: string
	readonly themeId: ThemeId
	readonly systemThemeGeneration: number
	readonly scrollRefs: {
		readonly prListScrollRef: MutableRefObject<ScrollBoxRenderable | null>
		readonly detailScrollRef: MutableRefObject<ScrollBoxRenderable | null>
		readonly detailPreviewScrollRef: MutableRefObject<ScrollBoxRenderable | null>
		readonly diffScrollRef: MutableRefObject<ScrollBoxRenderable | null>
	}
	readonly openInlineLink: (url: string) => void
	readonly diffFilePanel: DiffFilePanelBundle
}

export interface DiffFilePanelBundle {
	readonly visible: boolean
	readonly width: number
	readonly diffPaneWidth: number
	readonly files: readonly DiffFilePatch[]
	readonly currentFileIndex: number
	readonly pickerActive: boolean
	readonly pickerQuery: string
	readonly pickerSelectedIndex: number
	readonly pickerResults: readonly ChangedFileSearchResult[]
	readonly onSelectFile: (index: number) => void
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
			diffWrapMode={props.diffWrapMode}
			selectedDiffCommentAnchor={props.selectedDiffCommentAnchor}
			selectedDiffCommentLabel={props.selectedDiffCommentLabel}
			selectedDiffCommentThread={props.selectedDiffCommentThread}
			selectDiffCommentLine={props.selectDiffCommentLine}
			setDiffRenderableRef={props.setDiffRenderableRef}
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
