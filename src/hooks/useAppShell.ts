import { RegistryContext, useAtom, useAtomSet, useAtomValue } from "@effect/atom-react"
import { useRenderer, useTerminalDimensions } from "@opentui/react"
import * as AsyncResult from "effect/reactivity/AsyncResult"
import { useContext, useEffect, useRef, useState } from "react"
import type { AppCommand } from "../commands.js"

import { colors } from "../ui/colors.js"
import { usePullRequestSurface } from "../surfaces/pullRequest/usePullRequestSurface.js"
import { computeLayout, diffFilePanelWidthFor, isTerminalTooSmall } from "../workspace/layout.js"
import { getDetailPlaceholderContent, reviewStatusAfterSubmit } from "../workspace/placeholders.js"
import { computeModalLayouts } from "../workspace/modalLayouts.js"
import { computeWorkspaceDerivations } from "../workspace/derivations.js"
import { computeFooterProps } from "../workspace/footerProps.js"
import { computeHeaderDerivations, groupIndexAt } from "../workspace/headerDerivations.js"
import { commentsRowCountAtom, orderedCommentsAtom, pullRequestCommentsAtom, pullRequestCommentsLoadedAtom, selectedOrderedCommentAtom } from "../ui/comments/atoms.js"
import { filterDraftAtom, filterModeAtom, filterQueryAtom } from "../ui/filter/atoms.js"
import { selectedIndexAtom } from "../ui/listSelection/atoms.js"
import { noticeAtom } from "../ui/notice/atoms.js"
import { useFlashNotice } from "../ui/notice/useFlashNotice.js"
import { useCommentMutations } from "../ui/comments/useCommentMutations.js"
import { pullRequestDetailKey, queueSelectionAtom, usernameAtom } from "../ui/pullRequests/atoms.js"

import { useGitHubActions } from "./useGitHubActions.js"
import { useImperativeActions } from "./useImperativeActions.js"
import { useScrollRefs } from "./useScrollRefs.js"
import { useCommentsLoader } from "./useCommentsLoader.js"
import { useCommentsViewActions } from "./useCommentsViewActions.js"
import { useDiffLoader } from "./useDiffLoader.js"
import { useRunsView } from "./useRunsView.js"
import { useLinkNavigation } from "./useLinkNavigation.js"
import { useLoadingStatus } from "./useLoadingStatus.js"
import { useCommandRegistry } from "./useCommandRegistry.js"
import { useListSelectionStepping } from "./useListSelectionStepping.js"
import { useModalSelectionMovers } from "./useModalSelectionMovers.js"
import { useAppKeymap } from "./useAppKeymap.js"
import { useModalStack } from "./useModalStack.js"
import { useItemMutations } from "../item/useItemMutations.js"
import { useSelectionDerivations } from "./useSelectionDerivations.js"
import { useStartupTasks } from "./useStartupTasks.js"
import { usePasteRouter } from "./usePasteRouter.js"
import { useWorkspaceNavigation } from "./useWorkspaceNavigation.js"
import { useDiffSelectionSync } from "./useDiffSelectionSync.js"
import { useDiffViewState } from "./useDiffViewState.js"
import { useViewModeState } from "./useViewModeState.js"
import { DIFF_FILE_PANEL_AUTO_THRESHOLD, diffFilePanelOverrideAtom, selectedDiffKeyAtom, selectedDiffStateAtom } from "../ui/diff/atoms.js"
import { diffCommentThreadMapKey } from "../ui/diff/comments.js"
import { useDiffLineColors } from "../ui/diff/useDiffLineColors.js"
import { useDiffLocationPreservation } from "../ui/diff/useDiffLocationPreservation.js"
import { showScrollbarsAtom, themeIdAtom } from "../ui/theme/atoms.js"
import { useThemeModal } from "../ui/theme/useThemeModal.js"
import { useMergeFlow } from "../ui/merge/useMergeFlow.js"
import { initialCommentModalState, submitReviewOptions } from "../ui/modals.js"
import { useClampedIndex } from "../ui/useClampedIndex.js"
import { useCommandHandoffs } from "./useCommandHandoffs.js"
import { useDiffCommentDerivations } from "./useDiffCommentDerivations.js"
import { useDiffCommentNavigator } from "./useDiffCommentNavigator.js"
import { useItemModalActions } from "../item/useItemModalActions.js"
import { workspaceTabs, pullRequestTab, type WorkspaceTab } from "../workspaceSurfaces.js"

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
	const [notice, setNotice] = useAtom(noticeAtom)
	useEffect(() => {
		if (notice === null) return
		const handle = globalThis.setTimeout(() => setNotice((current) => (current === notice ? null : current)), 2500)
		return () => globalThis.clearTimeout(handle)
	}, [notice, setNotice])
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
		pullRequestStateModal,
		mergeModal,
		commentModal,
		deleteCommentModal,
		changedFilesModal,
		submitReviewModal,
		themeModal,
		commandPalette,
		setLabelModal,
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
	const { addPullRequestLabel, removePullRequestLabel, toggleDraftStatus, listPullRequestComments, pruneCache, closePullRequest, submitPullRequestReview, openUrl } =
		useGitHubActions()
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
		diffLineColorContextKey,
		diffCommentThreadAnchors,
	} = useDiffCommentDerivations({
		selectedDiffState,
		readyDiffFiles,
		effectiveDiffRenderView,
		diffWrapMode,
		diffWhitespaceMode,
		diffPaneWidth: diffFilePanelVisible ? diffPaneWidth : contentWidth,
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
		setNotice,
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
		syncDiffScrollState: () => syncDiffScrollState(),
	})

	const { setDiffRenderableRef, resetDiffLineColors } = useDiffLineColors({
		diffLineColorContextKey,
		effectiveDiffRenderView,
		selectedDiffCommentAnchor,
		selectedDiffCommentRangeAnchors,
		diffCommentThreadAnchors,
		suppressNextDiffCommentScrollRef,
		ensureDiffLineVisible: (line) => ensureDiffLineVisible(line),
	})

	useEffect(() => {
		if (!diffFullView) return
		if (!selectedDiffCommentAnchor) return
		ensureDiffLineVisible(selectedDiffCommentAnchor.renderLine)
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [diffFullView])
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
			resetDiffLineColors,
			loadPullRequestDiff,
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

	const { movePullRequestStateSelection, confirmPullRequestStateChange, confirmCloseModal, toggleLabelAtIndex, confirmSubmitReview } = useItemModalActions({
		pullRequestStateModal,
		setPullRequestStateModal,
		closeModal,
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
		showInlinePullRequestAuthor: activeTab === "assigned",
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
	const { showPaneSplit, filterPlaceholder, workspaceTopDividerJunctions, workspaceBottomDividerJunctions, preFooterDividerJunctions } = derivations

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
		selectedCommentsLength: selectedComments.length,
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

	const { headerRight, headerLeftWidth, homeCrumb } = computeHeaderDerivations({
		username,
		notice,
		filterMode,
		visibleFilterText,
		filterPlaceholder,
		retryProgress,
		loadingIndicator: isActiveSurfaceLoading || closeModal.running || pullRequestStateModal.running || mergeModal.running || submitReviewModal.running ? loadingIndicator : null,
		headerFooterWidth,
		title: "HOME",
	})
	return {
		isInitialLoading: false as const,
		terminalTooSmall,
		terminalWidth,
		terminalHeight,
		contentWidth,
		headerFooterWidth,
		headerRight,
		showWorkspaceTabs,
		activeTab,
		workspaceTabSurfaces,
		workspaceTabCounts,
		switchWorkspaceSurface,
		workspaceTopDividerJunctions,
		workspaceBottomDividerJunctions,
		preFooterDividerJunctions,
		showPaneSplit,
		dividerJunctionAt,
		layout,
		derivations,
		headerProps: {
			homeCrumb,
			headerLeftWidth,
		},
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
			diffWrapMode,
			selectedDiffCommentAnchor,
			selectedDiffCommentLabel,
			selectedDiffCommentThread,
			selectDiffCommentLine,
			setDiffRenderableRef,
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
	}
}
