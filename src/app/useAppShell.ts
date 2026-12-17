import { RegistryContext, useAtom, useAtomSet, useAtomValue } from "@effect/atom-react"
import { useRenderer, useTerminalDimensions } from "@opentui/react"
import * as AsyncResult from "effect/reactivity/AsyncResult"
import { useContext, useEffect, useMemo, useRef, useState } from "react"
import type { AppCommand } from "./commands/palette.js"

import { colors } from "../preferences/colors.js"
import { usePullRequestSurface } from "../features/pullRequests/usePullRequestSurface.js"
import { computeLayout, diffFilePanelWidthFor, isTerminalTooSmall } from "./workspace/layout.js"
import { getDetailPlaceholderContent, reviewStatusAfterSubmit } from "./workspace/placeholders.js"
import { computeModalLayouts } from "./workspace/modalLayouts.js"
import { computeWorkspaceDerivations } from "./workspace/derivations.js"
import { computeFooterProps } from "./workspace/footerProps.js"
import { computeHeaderDerivations, groupIndexAt } from "./workspace/headerDerivations.js"
import { workspaceTabsWidth } from "./workspace/WorkspaceTabs.js"
import {
	commentsRowCountAtom,
	orderedCommentsAtom,
	pullRequestCommentsAtom,
	pullRequestCommentsLoadedAtom,
	selectedOrderedCommentAtom,
} from "../features/pullRequests/comments/atoms.js"
import { filterDraftAtom, filterModeAtom, filterQueryAtom } from "../features/pullRequests/filter/atoms.js"
import { selectedIndexAtom } from "../features/pullRequests/selection.js"
import { useFlashNotice } from "./notice/useFlashNotice.js"
import { useToastManager } from "./notice/useToastManager.js"
import { useCommentMutations } from "../features/pullRequests/comments/useCommentMutations.js"
import { MERGE_QUEUE_VIEW, pullRequestDetailKey, pullRequestQueueFor, queueSelectionAtom, usernameAtom } from "../features/pullRequests/atoms.js"

import { useGitHubActions } from "./useGitHubActions.js"
import { useImperativeActions } from "./useImperativeActions.js"
import { useScrollRefs } from "./workspace/useScrollRefs.js"
import { useCommentsLoader } from "../features/pullRequests/comments/useCommentsLoader.js"
import { useCommentsViewActions } from "../features/pullRequests/comments/useCommentsViewActions.js"
import { useDiffLoader } from "../features/pullRequests/diff/useDiffLoader.js"
import { useRunsView } from "../features/pullRequests/runs/useRunsView.js"
import { useLinkNavigation } from "./workspace/useLinkNavigation.js"
import { useLoadingStatus } from "./useLoadingStatus.js"
import { useCommandRegistry } from "./commands/useCommandRegistry.js"
import { useListSelectionStepping } from "./workspace/useListSelectionStepping.js"
import { useModalSelectionMovers } from "./modals/useModalSelectionMovers.js"
import { useAppKeymap } from "./keymap/useAppKeymap.js"
import { useModalStack } from "./modals/useModalStack.js"
import { useItemMutations } from "../features/pullRequests/useItemMutations.js"
import { useSelectionDerivations } from "./workspace/useSelectionDerivations.js"
import { useStartupTasks } from "./useStartupTasks.js"
import { usePasteRouter } from "./keymap/usePasteRouter.js"
import { useWorkspaceNavigation } from "./workspace/useWorkspaceNavigation.js"
import { useDiffSelectionSync } from "../features/pullRequests/diff/useDiffSelectionSync.js"
import { useDiffViewState } from "../features/pullRequests/diff/useDiffViewState.js"
import { useViewModeState } from "./workspace/useViewModeState.js"
import { DIFF_FILE_PANEL_AUTO_THRESHOLD, diffFilePanelOverrideAtom, selectedDiffKeyAtom, selectedDiffStateAtom } from "../features/pullRequests/diff/atoms.js"
import { diffCommentThreadMapKey } from "../features/pullRequests/diff/comments.js"
import { formatDiffSelectionForCopy } from "../features/pullRequests/diff/diff.js"
import { diffViewportWidth } from "../features/pullRequests/diff/diffModel.js"
import { useDiffLocationPreservation } from "../features/pullRequests/diff/useDiffLocationPreservation.js"
import { showScrollbarsAtom, themeIdAtom } from "../preferences/themeAtoms.js"
import { useThemeModal } from "./modals/useThemeModal.js"
import { useMergeFlow } from "../features/pullRequests/merge/useMergeFlow.js"
import { initialCommentModalState } from "./modals/types.js"
import { submitReviewOptions } from "../features/pullRequests/comments/reviewOptions.js"
import { useClampedIndex } from "../ui/useClampedIndex.js"
import { useCommandHandoffs } from "./commands/useCommandHandoffs.js"
import { useDiffCommentDerivations } from "../features/pullRequests/diff/useDiffCommentDerivations.js"
import { useDiffCommentNavigator } from "../features/pullRequests/diff/useDiffCommentNavigator.js"
import { useItemModalActions } from "../features/pullRequests/useItemModalActions.js"
import { workspaceTabs, pullRequestTab, type WorkspaceTab } from "./workspace/tabs.js"

export interface UseAppShellInput {
	readonly systemThemeGeneration: number
	readonly onRefreshSystemTheme?: (() => void) | undefined
}

export const useAppShell = ({ systemThemeGeneration, onRefreshSystemTheme }: UseAppShellInput) => {
	const renderer = useRenderer()
	const { width, height } = useTerminalDimensions()
	const registry = useContext(RegistryContext)

	const setQueueSelection = useAtomSet(queueSelectionAtom)
	const [selectedIndex, setSelectedIndex] = useAtom(selectedIndexAtom)
	const { toasts, dismissToast, clearToasts } = useToastManager()
	const [filterQuery, setFilterQuery] = useAtom(filterQueryAtom)
	const [filterDraft, setFilterDraft] = useAtom(filterDraftAtom)
	const [filterMode, setFilterMode] = useAtom(filterModeAtom)
	const { viewMode, setViewMode, setDetailScrollOffset, commentsViewSelection, setCommentsViewSelection } = useViewModeState()
	const detailFullView = viewMode === "detail"
	const diffFullView = viewMode === "diff"
	const commentsViewActive = viewMode === "comments"
	const runsFullView = viewMode === "runs"
	const {
		diffFileIndex,
		setDiffFileIndex,
		diffScrollTop,
		setDiffScrollTop,
		diffRenderView,
		setDiffRenderView,
		diffWrapMode,
		diffWhitespaceMode,
		diffCommentAnchorIndex,
		setDiffCommentAnchorIndex,
		diffPreferredSide,
		setDiffPreferredSide,
		diffCommentRangeStartIndex,
		setDiffCommentRangeStartIndex,
		diffCommentThreads,
		setDiffCommentThreads,
		setDiffCommentsLoaded,
		setPullRequestDiffCache,
	} = useDiffViewState()
	const setPullRequestComments = useAtomSet(pullRequestCommentsAtom)
	const setPullRequestCommentsLoaded = useAtomSet(pullRequestCommentsLoadedAtom)
	const themeId = useAtomValue(themeIdAtom)
	const showScrollbars = useAtomValue(showScrollbarsAtom)
	const {
		activeModal,
		closeActiveModal,
		labelModalActive,
		closeModalActive,
		dequeueModalActive,
		pullRequestStateModalActive,
		mergeModalActive,
		commentModalActive,
		deleteCommentModalActive,
		commentThreadModalActive,
		changedFilesModalActive,
		submitReviewModalActive,
		themeModalActive,
		commandPaletteActive,
		labelModal,
		closeModal,
		dequeueModal,
		pullRequestStateModal,
		mergeModal,
		commentModal,
		deleteCommentModal,
		changedFilesModal,
		submitReviewModal,
		themeModal,
		commandPalette,
		setLabelModal,
		setDequeueModal,
		setPullRequestStateModal,
		setMergeModal,
		setCommentModal,
		setDeleteCommentModal,
		setCommentThreadModal,
		setChangedFilesModal,
		setSubmitReviewModal,
		setThemeModal,
		setCommandPalette,
	} = useModalStack()
	const [startupLoadComplete, setStartupLoadComplete] = useState(false)
	const usernameResult = useAtomValue(usernameAtom)
	const {
		addPullRequestLabel,
		removePullRequestLabel,
		toggleDraftStatus,
		listPullRequestComments,
		pruneCache,
		closePullRequest,
		dequeuePullRequest,
		submitPullRequestReview,
		openUrl,
	} = useGitHubActions()
	const terminalWidth = width ?? 100
	const terminalHeight = height ?? 24
	const terminalTooSmall = isTerminalTooSmall(terminalWidth, terminalHeight)
	const showWorkspaceTabs = viewMode === "list"
	const diffFilePanelOverride = useAtomValue(diffFilePanelOverrideAtom)
	const setDiffFilePanelOverride = useAtomSet(diffFilePanelOverrideAtom)
	const diffFilePanelAutoVisible = terminalWidth >= DIFF_FILE_PANEL_AUTO_THRESHOLD
	const diffFilePanelVisible = diffFullView && (diffFilePanelOverride ?? diffFilePanelAutoVisible)
	const layout = computeLayout({
		terminalWidth,
		terminalHeight,
		showWorkspaceTabs,
		showDiffFilePanel: diffFilePanelVisible,
		diffFilePanelWidth: diffFilePanelWidthFor(terminalWidth),
	})
	const {
		contentWidth,
		isWideLayout,
		rightPaneWidth,
		rightContentWidth,
		dividerJunctionAt,
		wideBodyHeight,
		headerFooterWidth,
		fullscreenContentWidth,
		diffFilePanelEffectiveWidth,
		diffPaneWidth,
	} = layout
	const refreshGenerationRef = useRef(0)
	const { detailScrollRef, detailPreviewScrollRef, diffScrollRef, prListScrollRef, prListScrollPersistedRef, suppressNextDiffCommentScrollRef } = useScrollRefs()

	const flashNotice = useFlashNotice()

	useEffect(() => {
		renderer.setBackgroundColor(colors.background)
	}, [renderer, themeId, systemThemeGeneration])

	const themeModalActions = useThemeModal({ themeModal, setThemeModal, closeActiveModal, flashNotice, onRefreshSystemTheme })

	useEffect(
		() => () => {
			refreshGenerationRef.current += 1
		},
		[],
	)

	const visibleFilterText = filterMode ? filterDraft : filterQuery
	const username = AsyncResult.isSuccess(usernameResult) ? usernameResult.value : null

	const prSurface = usePullRequestSurface({
		renderer,
		refreshGenerationRef,
		username,
		selectedIndex,
		setSelectedIndex,
		setQueueSelection,
		visibleFilterText,
		listVisible: showWorkspaceTabs,
		flashNotice,
		clearToasts,
		prListScrollRef,
		prListScrollPersistedRef,
	})
	const {
		pullRequestResult,
		pullRequestStatus,
		pullRequestError,
		activeView,
		setActiveView,
		activeViews,
		currentQueueCacheKey,
		pullRequestLoad,
		loadedPullRequestCount,
		workspaceTabCounts,
		loadMoreRowSelected,
		loadMoreSlotAvailable,
		pullRequests,
		visiblePullRequests,
		visibleGroups,
		groupStarts,
		selectedPullRequest,
		pullRequestListRows,
		setPullRequestOverrides,
		setRecentlyCompletedPullRequests,
		retryProgress,
		loadMorePullRequests,
		isLoadingMorePullRequests,
		resetLoadingMore,
		cancelRefreshToast,
		refreshPullRequests,
		detailHydrationState,
		resetHydration,
		selectPullRequestByUrl,
	} = prSurface
	const isInitialLoading = !startupLoadComplete && pullRequestStatus === "loading" && pullRequests.length === 0

	const workspaceTabSurfaces: readonly WorkspaceTab[] = workspaceTabs
	const activeTab: WorkspaceTab = pullRequestTab(activeView)
	const pullRequestComments = useAtomValue(pullRequestCommentsAtom)
	const selectedDiffKey = useAtomValue(selectedDiffKeyAtom)
	const selectedDiffState = useAtomValue(selectedDiffStateAtom)
	const {
		selectedCommentSubject,
		selectedCommentKey,
		selectedItemLabels,
		selectedComments,
		selectedCommentsStatus,
		selectedCommentsLoadState,
		effectiveDiffRenderView,
		readyDiffFiles,
		changedFileResults,
	} = useSelectionDerivations({
		diffRenderView,
		contentWidth,
		changedFilesModalActive,
		changedFilesQuery: changedFilesModal.query,
	})
	const {
		displayedDiffState,
		stackedDiffFiles,
		diffCommentAnchors,
		selectedDiffCommentAnchorIndex,
		selectedDiffCommentAnchor,
		diffCommentRangeStartAnchor,
		selectedDiffCommentRangeAnchors,
		diffCommentRangeActive,
		selectedDiffCommentLabel,
		selectedDiffCommentThread,
		diffCommentThreadAnchors,
	} = useDiffCommentDerivations({
		selectedDiffState,
		readyDiffFiles,
		effectiveDiffRenderView,
		diffWrapMode,
		diffContentWidth: diffViewportWidth(diffFilePanelVisible ? diffPaneWidth : contentWidth, showScrollbars),
		diffFullView,
		diffCommentAnchorIndex,
		diffCommentRangeStartIndex,
		selectedDiffKey,
		diffCommentThreads,
	})
	const getCurrentGroupIndex = (current: number) => groupIndexAt(groupStarts, current)
	const { updatePullRequest, markPullRequestCompleted, restoreOptimisticPullRequest } = useItemMutations({
		pullRequests,
		setPullRequestOverrides,
		setRecentlyCompletedPullRequests,
	})

	const { switchViewTo, switchQueueMode, switchWorkspaceSurface, cycleWorkspaceSurface } = useWorkspaceNavigation({
		registry,
		activeView,
		activeViews,
		currentQueueCacheKey,
		selectedIndex,
		setSelectedIndex,
		setQueueSelection,
		setActiveView,
		setViewMode,
		setDiffCommentRangeStartIndex,
		setFilterDraft,
		setFilterMode,
		clearToasts,
		cancelRefreshToast,
		filterQuery,
		filterMode,
		setRecentlyCompletedPullRequests,
		workspaceTabSurfaces,
		refreshGenerationRef,
		resetHydration,
		resetLoadingMore,
	})
	const { loadPullRequestComments } = useCommentsLoader({
		readCommentsLoadState: () => registry.get(pullRequestCommentsLoadedAtom),
		readComments: () => registry.get(pullRequestCommentsAtom),
		setPullRequestComments,
		setPullRequestCommentsLoaded,
		listPullRequestComments,
		flashNotice,
	})

	useClampedIndex(visiblePullRequests.length + (loadMoreSlotAvailable ? 1 : 0), setSelectedIndex)

	useStartupTasks({
		currentQueueCacheKey,
		selectedIndex,
		persistQueueSelection: !filterMode && filterQuery.length === 0,
		pruneCache,
		setQueueSelection,
	})

	useDiffSelectionSync({
		selectedIndex,
		readyDiffFiles,
		diffCommentAnchors,
		diffFullView,
		selectedDiffCommentAnchor,
		detailPreviewScrollRef,
		setDiffFileIndex,
		setDiffScrollTop,
		setDiffCommentAnchorIndex,
		setDiffPreferredSide,
		setDiffCommentRangeStartIndex,
	})

	const diffNav = useDiffCommentNavigator({
		diffFullView,
		diffFileIndex,
		setDiffFileIndex,
		setDiffScrollTop,
		diffCommentAnchorIndex,
		setDiffCommentAnchorIndex,
		diffPreferredSide,
		setDiffPreferredSide,
		diffCommentRangeStartAnchor,
		setDiffCommentRangeStartIndex,
		diffCommentAnchors,
		diffCommentThreadAnchors,
		selectedDiffCommentAnchor,
		selectedDiffCommentAnchorIndex,
		selectedDiffCommentThread,
		diffCommentRangeActive,
		stackedDiffFiles,
		readyDiffFiles,
		wideBodyHeight,
		diffScrollRef,
		suppressNextDiffCommentScrollRef,
		selectedPullRequest,
		changedFilesModal,
		changedFileResults,
		closeActiveModal,
		setChangedFilesModal,
		setCommentModal,
		setCommentThreadModal,
		initialCommentModalState,
		flashNotice,
	})
	const {
		syncDiffScrollState,
		ensureDiffLineVisible,
		jumpDiffFile,
		jumpDiffHunk,
		selectDiffFile,
		openChangedFilesModal,
		selectChangedFile,
		moveDiffCommentAnchor,
		moveDiffCommentToBoundary,
		alignSelectedDiffCommentAnchor,
		selectDiffCommentSide,
		selectDiffCommentLine,
		openDiffCommentModal,
		openSelectedDiffComment,
		toggleDiffCommentRange,
		moveDiffCommentThread,
	} = diffNav

	useDiffLocationPreservation({
		diffFullView,
		selectedDiffCommentAnchor,
		diffCommentAnchors,
		diffWhitespaceMode,
		diffScrollRef,
		wideBodyHeight,
		suppressNextDiffCommentScrollRef,
		setDiffCommentAnchorIndex,
		setDiffFileIndex,
		syncDiffScrollState,
	})

	useEffect(() => {
		const suppressed = suppressNextDiffCommentScrollRef.current
		suppressNextDiffCommentScrollRef.current = false
		if (diffFullView && selectedDiffCommentAnchor && !suppressed) ensureDiffLineVisible(selectedDiffCommentAnchor.renderLine)
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [diffFullView, selectedDiffCommentAnchor])

	const selectedPullRequestDetailKey = selectedPullRequest ? pullRequestDetailKey(selectedPullRequest) : null
	const { selectedPullRequestDetailError, isActiveSurfaceLoading, loadingFrame, loadingIndicator } = useLoadingStatus({
		selectedPullRequestDetailKey,
		detailHydrationState,
		pullRequestResult,
		pullRequestLoad,
		pullRequestStatus,
		isLoadingMorePullRequests,
		selectedCommentsStatus,
		selectedDiffState,
		labelModal,
		closeModal,
		dequeueModal,
		pullRequestStateModal,
		mergeModal,
		submitReviewModal,
		isInitialLoading,
		startupLoadComplete,
		setStartupLoadComplete,
	})

	const detailPlaceholderContent = getDetailPlaceholderContent({
		status: pullRequestStatus,
		retryProgress,
		loadingIndicator,
		visibleCount: visiblePullRequests.length,
		filterText: visibleFilterText,
		activeTab,
	})
	const isSelectedPullRequestDetailLoading = selectedPullRequest !== null && !selectedPullRequest.detailLoaded && selectedPullRequestDetailError === null
	const isSelectedPullRequestDetailError = selectedPullRequest !== null && !selectedPullRequest.detailLoaded && selectedPullRequestDetailError !== null
	const halfPage = Math.max(1, Math.floor(wideBodyHeight / 2))

	const runsView = useRunsView(selectedPullRequest, halfPage)

	const { loadPullRequestDiff } = useDiffLoader({
		registry,
		setPullRequestDiffCache,
		setDiffCommentsLoaded,
		setDiffCommentThreads,
		flashNotice,
	})

	const orderedComments = useAtomValue(orderedCommentsAtom)
	const selectedOrderedComment = useAtomValue(selectedOrderedCommentAtom)
	const commentsRowCount = useAtomValue(commentsRowCountAtom)
	const { scrollDetailPreviewBy, scrollDetailPreviewTo, scrollDetailFullViewBy, scrollDetailFullViewTo, setCommentEditorValue, editSubmitReview, openDiffView } =
		useImperativeActions({
			contentWidth,
			detailScrollRef,
			detailPreviewScrollRef,
			diffScrollRef,
			setDetailScrollOffset,
			setCommentModal,
			setSubmitReviewModal,
			setViewMode,
			setDiffFileIndex,
			setDiffScrollTop,
			setDiffCommentAnchorIndex,
			setDiffPreferredSide,
			setDiffCommentRangeStartIndex,
			setDiffRenderView,
			selectedPullRequest,
			loadPullRequestDiff,
		})

	const { submitCommentModal, openNewIssueCommentModal, openReplyToSelectedComment, openEditSelectedComment, openDeleteSelectedComment, confirmDeleteComment } =
		useCommentMutations({
			selectedCommentSubject,
			selectedCommentKey,
			selectedOrderedComment,
			selectedComments,
			username,
			pullRequestComments,
			diffCommentThreads,
			commentModal,
			deleteCommentModal,
			setCommentModal,
			setDeleteCommentModal,
			setPullRequestComments,
			setDiffCommentThreads,
			setDiffCommentRangeStartIndex,
			closeActiveModal,
			flashNotice,
			diffCommentThreadMapKey,
		})

	const { openCommentsView, closeCommentsView, moveCommentsSelection, setCommentsSelection, confirmCommentSelection, openSelectedCommentInBrowser, refreshSelectedComments } =
		useCommentsViewActions({
			activeCommentKey: commentsViewActive ? selectedCommentKey : null,
			selectedPullRequest,
			selectedComments,
			orderedComments,
			commentsViewSelection,
			commentsRowCount,
			selectedOrderedComment,
			setViewMode,
			setCommentsViewSelection,
			loadPullRequestComments,
			openNewIssueCommentModal,
			openReplyToSelectedComment,
			openUrl,
			flashNotice,
		})

	const { movePullRequestStateSelection, confirmPullRequestStateChange, confirmCloseModal, confirmDequeueModal, toggleLabelAtIndex, confirmSubmitReview } = useItemModalActions({
		pullRequestStateModal,
		setPullRequestStateModal,
		closeModal,
		dequeueModal,
		setDequeueModal,
		labelModal,
		setLabelModal,
		submitReviewModal,
		setSubmitReviewModal,
		submitReviewOptions,
		reviewStatusAfterSubmit,
		pullRequests,
		closeActiveModal,
		flashNotice,
		updatePullRequest,
		markPullRequestCompleted,
		restoreOptimisticPullRequest,
		refreshPullRequests,
		toggleDraftStatus,
		closePullRequest,
		dequeuePullRequest,
		refreshMergeQueue: () => {
			if (activeTab !== "mergeQueue") registry.refresh(pullRequestQueueFor(MERGE_QUEUE_VIEW))
		},
		submitPullRequestReview,
		addPullRequestLabel,
		removePullRequestLabel,
	})

	const { openInlineLink } = useLinkNavigation({
		pullRequests,
		setViewMode,
		selectPullRequestByUrl,
		openUrl,
		flashNotice,
	})

	const { openThemeModal, closeThemeModal, moveThemeSelection, updateThemeQuery, toggleThemeTone, toggleThemeMode, editThemeQuery } = themeModalActions

	const { openMergeModal, cancelOrCloseMergeModal, confirmMergeAction, cycleMergeMethod, moveMergeSelection } = useMergeFlow({
		mergeModal,
		setMergeModal,
		selectedPullRequest,
		pullRequests,
		closeActiveModal,
		flashNotice,
		updatePullRequest,
		markPullRequestCompleted,
		restoreOptimisticPullRequest,
		refreshPullRequests,
	})

	usePasteRouter({
		renderer,
		commandPaletteActive,
		themeModalActive,
		themeModal,
		commentModalActive,
		submitReviewModalActive,
		labelModalActive,
		changedFilesModalActive,
		filterMode,
		setCommandPalette,
		editThemeQuery,
		setSubmitReviewModal,
		setLabelModal,
		setChangedFilesModal,
		setFilterDraft,
	})

	const diffSelectionCopy = useMemo(
		() => formatDiffSelectionForCopy(selectedDiffCommentAnchor, selectedDiffCommentRangeAnchors),
		[selectedDiffCommentAnchor, selectedDiffCommentRangeAnchors],
	)
	const { commandPaletteCommands, selectedCommandIndex, selectedCommand, runCommand, runCommandById } = useCommandRegistry({
		commandPaletteActive,
		commandPalette,
		commentsViewActive,
		diffFullView,
		detailFullView,
		runtimeSnapshot: {
			readyDiffFileCount: readyDiffFiles.length,
			diffFileIndex,
			selectedDiffCommentAnchorLabel: selectedDiffCommentLabel,
			selectedDiffCopyText: diffSelectionCopy?.text ?? null,
			selectedDiffCopyLineCount: diffSelectionCopy?.lineCount ?? 0,
			selectedDiffCommentThreadCount: selectedDiffCommentThread.length,
			hasDiffCommentThreads: diffCommentThreadAnchors.length > 0,
			diffRangeActive: diffCommentRangeActive,
			selectedCommentsStatus,
			selectedOrderedComment,
			username,
		},
		closeActiveModal,
		flashNotice,
	})

	useCommandHandoffs({
		renderer,
		selectedPullRequest,
		refreshPullRequests,
		loadMorePullRequests,
		loadPullRequestDiff,
		flashNotice,
		switchViewTo,
		openThemeModal,
		openMergeModal,
		openCommentsView,
		openDiffView,
		openChangedFilesModal,
		toggleDiffFilePanel: () => {
			const currentlyVisible = diffFilePanelOverride ?? diffFilePanelAutoVisible
			setDiffFilePanelOverride(!currentlyVisible)
		},
		jumpDiffFile,
		jumpDiffHunk,
		moveDiffCommentThread,
		openSelectedDiffComment,
		toggleDiffCommentRange,
		openDiffCommentModal,
		openReplyToSelectedComment,
		openEditSelectedComment,
		openDeleteSelectedComment,
	})

	const { scrollCommentThread, moveLabelSelection, moveChangedFileSelection, moveSubmitReviewActionSelection, moveCommandPaletteSelection, selectCommandPaletteIndex } =
		useModalSelectionMovers({
			labelModal,
			commandPaletteCommands,
			changedFileResultsLength: changedFileResults.length,
			submitReviewOptionsLength: submitReviewOptions.length,
			setCommentThreadModal,
			setLabelModal,
			setChangedFilesModal,
			setSubmitReviewModal,
			setCommandPalette,
		})
	const runCommandPaletteCommand = (command: AppCommand) => {
		runCommand(command, { notifyDisabled: true, closePalette: true })
	}
	const { stepSelected, stepSelectedDown, stepSelectedUp, stepSelectedDownWithLoadMore, stepSelectedUpWrap, moveSelectedToPreviousGroup, moveSelectedToNextGroup } =
		useListSelectionStepping({
			visiblePullRequests,
			loadMoreSlotAvailable,
			groupStarts,
			getCurrentGroupIndex,
			setSelectedIndex,
		})
	const handleQuitOrClose = () => {
		if (themeModalActive) {
			closeThemeModal(false)
			return
		}
		if (activeModal._tag !== "None") {
			closeActiveModal()
			return
		}
		runCommandById("app.quit")
	}

	useAppKeymap({
		disabled: terminalTooSmall,
		closeModalActive,
		dequeueModalActive,
		pullRequestStateModalActive,
		mergeModalActive,
		commentThreadModalActive,
		changedFilesModalActive,
		submitReviewModalActive,
		labelModalActive,
		themeModalActive,
		commentModalActive,
		deleteCommentModalActive,
		commandPaletteActive,
		filterMode,
		diffFullView,
		runsFullView: runsView.runsFullView,
		runsViewCtx: runsView.ctx,
		detailFullView,
		commentsViewActive,
		themeModal,
		submitReviewModal,
		mergeModal,
		commandPaletteSelectedCommand: selectedCommand,
		activeTab,
		workspaceTabSurfaces,
		closeActiveModal,
		confirmCloseModal,
		confirmDequeueModal,
		confirmPullRequestStateChange,
		movePullRequestStateSelection,
		cancelOrCloseMergeModal,
		confirmMergeAction,
		cycleMergeMethod,
		moveMergeSelection,
		openDiffCommentModal,
		scrollCommentThread,
		changedFileResultsLength: changedFileResults.length,
		selectChangedFile,
		moveChangedFileSelection,
		setSubmitReviewModal,
		confirmSubmitReview,
		editSubmitReview,
		moveSubmitReviewActionSelection,
		toggleLabelAtIndex,
		moveLabelSelection,
		closeThemeModal,
		updateThemeQuery,
		toggleThemeMode,
		toggleThemeTone,
		moveThemeSelection,
		confirmDeleteComment,
		runCommandPaletteCommand,
		moveCommandPaletteSelection,
		setFilterDraft,
		setFilterMode,
		setFilterQuery,
		filterQuery,
		filterDraft,
		halfPage,
		diffCommentRangeActive,
		setDiffCommentRangeStartIndex,
		runCommandById,
		openSelectedDiffComment,
		moveDiffCommentAnchor,
		moveDiffCommentToBoundary,
		alignSelectedDiffCommentAnchor,
		selectDiffCommentSide,
		scrollDetailFullViewBy,
		scrollDetailFullViewTo,
		commentsRowCount,
		selectedOrderedComment,
		username,
		moveCommentsSelection,
		setCommentsSelection,
		closeCommentsView,
		openSelectedCommentInBrowser,
		refreshSelectedComments,
		confirmCommentSelection,
		visiblePullRequestsLength: visiblePullRequests.length,
		selectedPullRequest,
		loadMoreRowSelected,
		loadMorePullRequests,
		switchQueueMode,
		switchWorkspaceSurface,
		cycleWorkspaceSurface,
		scrollDetailPreviewBy,
		scrollDetailPreviewTo,
		stepSelected,
		stepSelectedUp,
		stepSelectedDown,
		stepSelectedUpWrap,
		stepSelectedDownWithLoadMore,
		moveSelectedToPreviousGroup,
		moveSelectedToNextGroup,
		setSelectedIndex,
		handleQuitOrClose,
		setCommandPalette,
		setChangedFilesModal,
		setLabelModal,
		editThemeQuery,
	})

	const derivations = computeWorkspaceDerivations({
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
		showInlinePullRequestAuthor: activeTab === "assigned" || activeTab === "mergeQueue",
		mergeQueueMode: activeTab === "mergeQueue",
		username,
		pullRequestListRows,
		visibleGroups,
		pullRequestLoadMoreSlotAvailable: loadMoreSlotAvailable,
		isLoadingMorePullRequests,
		loadedPullRequestCount,
		loadingIndicator,
		visibleFilterText,
		selectPullRequestByUrl,
		loadMoreSelected: loadMoreRowSelected,
		onSelectLoadMore: () => {
			if (loadMorePullRequests()) setSelectedIndex(visiblePullRequests.length)
		},
		diffFilePanelDividerColumn: diffFilePanelVisible ? diffFilePanelEffectiveWidth : null,
	})
	const { showPaneSplit, filterPlaceholder, workspaceTopDividerJunctions, workspaceTabsDividerJunctions, preFooterDividerJunctions } = derivations

	const modalLayouts = computeModalLayouts({
		contentWidth,
		terminalHeight,
		longestLabelName: labelModal.availableLabels.reduce((max, label) => Math.max(max, label.name.length), 0),
		longestDiffFileName: changedFilesModalActive ? readyDiffFiles.reduce((max, file) => Math.max(max, file.name.length), 0) : 0,
		changedFilesModalActive,
	})
	const commentAnchorLabel = ((): string => {
		if (commentModalActive) {
			if (commentModal.target.kind === "issue") return selectedCommentSubject ? `New comment on #${selectedCommentSubject.number}` : "New comment"
			if (commentModal.target.kind === "reply") return `Reply on ${commentModal.target.anchorLabel}`
			if (commentModal.target.kind === "edit") return commentModal.target.anchorLabel
		}
		return selectedDiffCommentAnchor && selectedDiffCommentLabel ? `${selectedDiffCommentAnchor.path} ${selectedDiffCommentLabel}` : "No diff line selected"
	})()
	const footerProps = computeFooterProps({
		width: headerFooterWidth,
		filterMode,
		filterQuery,
		detailFullView,
		diffFullView,
		diffCommentRangeActive,
		runsFullView,
		runsInDetail: runsView.inDetail,
		commentsViewActive,
		selectedCommentsStatus,
		selectedOrderedComment,
		username,
		selectedPullRequest,
		pullRequestStatus,
	})
	if (isInitialLoading) {
		return {
			isInitialLoading: true as const,
			terminalTooSmall,
			terminalWidth,
			terminalHeight,
			contentWidth,
			detailPlaceholderContent,
			loadingFrame,
			footerProps,
		}
	}

	const workspaceTabsBarWidth = Math.max(24, contentWidth - 1)
	const { headerRight } = computeHeaderDerivations({
		username,
		filterMode,
		visibleFilterText,
		filterPlaceholder,
		retryProgress,
		loadingIndicator:
			isActiveSurfaceLoading || closeModal.running || dequeueModal.running || pullRequestStateModal.running || mergeModal.running || submitReviewModal.running
				? loadingIndicator
				: null,
		availableWidth: Math.max(0, workspaceTabsBarWidth - workspaceTabsWidth(workspaceTabCounts, workspaceTabSurfaces) - 1),
	})
	return {
		isInitialLoading: false as const,
		terminalTooSmall,
		terminalWidth,
		terminalHeight,
		contentWidth,
		headerRight,
		showWorkspaceTabs,
		activeTab,
		workspaceTabSurfaces,
		workspaceTabCounts,
		switchWorkspaceSurface,
		workspaceTopDividerJunctions,
		workspaceTabsDividerJunctions,
		preFooterDividerJunctions,
		showPaneSplit,
		dividerJunctionAt,
		layout,
		derivations,
		contentProps: {
			showScrollbars,
			commentsViewActive,
			diffFullView,
			runsView,
			detailFullView,
			layout,
			derivations,
			selectedPullRequest,
			selectedComments,
			selectedCommentsStatus,
			selectedCommentsLoadState,
			detailPlaceholderContent,
			isSelectedPullRequestDetailLoading,
			isSelectedPullRequestDetailError,
			selectedPullRequestDetailError,
			commentsViewSelection,
			orderedComments,
			selectedCommentSubject,
			displayedDiffState,
			stackedDiffFiles,
			diffScrollTop,
			effectiveDiffRenderView,
			diffWhitespaceMode,
			selectedDiffCommentAnchor,
			selectedDiffCommentLabel,
			selectedDiffCommentThread,
			selectDiffCommentLine,
			selectedDiffCommentRangeAnchors,
			diffCommentThreadAnchors,
			loadingIndicator,
			themeId,
			systemThemeGeneration,
			scrollRefs: { prListScrollRef, detailScrollRef, detailPreviewScrollRef, diffScrollRef },
			openInlineLink,
			diffFilePanel: {
				visible: diffFilePanelVisible,
				width: diffFilePanelEffectiveWidth,
				diffPaneWidth,
				files: readyDiffFiles,
				currentFileIndex: diffFileIndex,
				pickerActive: changedFilesModalActive,
				pickerQuery: changedFilesModal.query,
				pickerSelectedIndex: changedFilesModal.selectedIndex,
				pickerResults: changedFileResults,
				onSelectFile: selectDiffFile,
			},
		},
		footerProps,
		modalsProps: {
			activeModal,
			loadingIndicator,
			selectedItemLabels,
			commentAnchorLabel,
			selectedDiffCommentThread,
			changedFileResults,
			readyDiffFileCount: readyDiffFiles.length,
			commandPaletteCommands,
			selectedCommandIndex,
			onSelectCommandIndex: selectCommandPaletteIndex,
			onRunCommand: runCommandPaletteCommand,
			onCommentChange: setCommentEditorValue,
			onCommentSubmit: submitCommentModal,
			layouts: modalLayouts,
			suppressChangedFilesModal: diffFilePanelVisible,
		},
		toastProps: {
			toasts,
			terminalWidth,
			terminalHeight,
			onDismiss: dismissToast,
		},
	}
}
