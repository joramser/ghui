import type { AppCommand } from "../commands/palette.js"
import type { DiffCommentSide, PullRequestComment, PullRequestItem } from "../../features/pullRequests/model/domain.js"
import type { ChangedFilesModalState, CommandPaletteState, LabelModalState, MergeModalState, SubmitReviewModalState, ThemeModalState } from "../modals/types.js"
import { canEditComment } from "../../features/pullRequests/comments/useCommentMutations.js"
import type { RunsViewCtx } from "./runsView.js"
import type { WorkspaceTab } from "../workspace/tabs.js"
import { useKeymapWiring } from "./useKeymapWiring.js"
import type { CommentEditorValue } from "../../features/pullRequests/comments/commentEditor.js"

export interface UseAppKeymapInput {
	readonly disabled: boolean

	// Active flags
	readonly closeModalActive: boolean
	readonly dequeueModalActive: boolean
	readonly pullRequestStateModalActive: boolean
	readonly mergeModalActive: boolean
	readonly commentThreadModalActive: boolean
	readonly changedFilesModalActive: boolean
	readonly submitReviewModalActive: boolean
	readonly labelModalActive: boolean
	readonly themeModalActive: boolean
	readonly commentModalActive: boolean
	readonly deleteCommentModalActive: boolean
	readonly commandPaletteActive: boolean
	readonly filterMode: boolean
	readonly diffFullView: boolean
	readonly runsFullView: boolean
	readonly detailFullView: boolean
	readonly commentsViewActive: boolean

	// Modal state needed for derived flags
	readonly themeModal: ThemeModalState
	readonly submitReviewModal: SubmitReviewModalState
	readonly mergeModal: MergeModalState
	readonly commandPaletteSelectedCommand: AppCommand | null

	// Tabs
	readonly activeTab: WorkspaceTab
	readonly workspaceTabSurfaces: readonly WorkspaceTab[]

	// Modal action handlers
	readonly closeActiveModal: () => void
	readonly confirmCloseModal: () => void
	readonly confirmDequeueModal: () => void
	readonly confirmPullRequestStateChange: () => void
	readonly movePullRequestStateSelection: () => void
	readonly cancelOrCloseMergeModal: () => void
	readonly confirmMergeAction: () => void
	readonly cycleMergeMethod: (delta: -1 | 1) => void
	readonly moveMergeSelection: (delta: -1 | 1) => void
	readonly openDiffCommentModal: () => void
	readonly scrollCommentThread: (delta: number) => void
	readonly changedFileResultsLength: number
	readonly selectChangedFile: () => void
	readonly moveChangedFileSelection: (delta: -1 | 1) => void
	readonly setSubmitReviewModal: (next: SubmitReviewModalState | ((prev: SubmitReviewModalState) => SubmitReviewModalState)) => void
	readonly confirmSubmitReview: () => void
	readonly editSubmitReview: (transform: (value: CommentEditorValue) => CommentEditorValue) => void
	readonly moveSubmitReviewActionSelection: (delta: -1 | 1) => void
	readonly toggleLabelAtIndex: () => void
	readonly moveLabelSelection: (delta: -1 | 1) => void
	readonly closeThemeModal: (apply: boolean) => void
	readonly updateThemeQuery: (query: string, options?: { readonly previewFirst?: boolean; readonly filterMode?: boolean }) => void
	readonly toggleThemeMode: () => void
	readonly toggleThemeTone: () => void
	readonly moveThemeSelection: (delta: -1 | 1) => void
	readonly confirmDeleteComment: () => void
	readonly runCommandPaletteCommand: (command: AppCommand) => void
	readonly moveCommandPaletteSelection: (delta: -1 | 1) => void

	// Filter-mode actions
	readonly setFilterDraft: (next: string | ((prev: string) => string)) => void
	readonly setFilterMode: (next: boolean) => void
	readonly setFilterQuery: (next: string) => void
	readonly filterQuery: string
	readonly filterDraft: string

	// Runs view
	readonly runsViewCtx: RunsViewCtx

	// Diff actions
	readonly halfPage: number
	readonly diffCommentRangeActive: boolean
	readonly setDiffCommentRangeStartIndex: (next: number | null) => void
	readonly runCommandById: (id: string, options?: { readonly notifyDisabled?: boolean }) => boolean
	readonly openSelectedDiffComment: () => void
	readonly moveDiffCommentAnchor: (delta: number, options?: { readonly preserveViewportRow?: boolean }) => void
	readonly moveDiffCommentToBoundary: (boundary: "first" | "last") => void
	readonly alignSelectedDiffCommentAnchor: (position: "top" | "center" | "bottom") => void
	readonly selectDiffCommentSide: (side: DiffCommentSide) => void

	// Detail actions
	readonly scrollDetailFullViewBy: (delta: number) => void
	readonly scrollDetailFullViewTo: (y: number) => void

	// Comments view
	readonly commentsRowCount: number
	readonly selectedOrderedComment: PullRequestComment | null
	readonly username: string | null
	readonly moveCommentsSelection: (delta: number) => void
	readonly setCommentsSelection: (index: number) => void
	readonly closeCommentsView: () => void
	readonly openSelectedCommentInBrowser: () => void
	readonly refreshSelectedComments: () => void
	readonly confirmCommentSelection: () => void

	// List nav
	readonly visiblePullRequestsLength: number
	readonly selectedPullRequest: PullRequestItem | null
	readonly loadMoreRowSelected: boolean
	readonly loadMorePullRequests: () => boolean | Promise<void> | void
	readonly switchQueueMode: (delta: 1 | -1) => void
	readonly switchWorkspaceSurface: (next: WorkspaceTab) => void
	readonly cycleWorkspaceSurface: (delta: 1 | -1) => void
	readonly scrollDetailPreviewBy: (y: number) => void
	readonly scrollDetailPreviewTo: (y: number) => void
	readonly stepSelected: (delta: number) => void
	readonly stepSelectedUp: (count?: number) => void
	readonly stepSelectedDown: (count?: number) => void
	readonly stepSelectedUpWrap: () => void
	readonly stepSelectedDownWithLoadMore: () => void
	readonly moveSelectedToPreviousGroup: () => void
	readonly moveSelectedToNextGroup: () => void
	readonly setSelectedIndex: (next: number | ((current: number) => number)) => void

	// Shell
	readonly handleQuitOrClose: () => void

	// Text-input dispatch
	readonly setCommandPalette: (next: CommandPaletteState | ((prev: CommandPaletteState) => CommandPaletteState)) => void
	readonly setChangedFilesModal: (next: ChangedFilesModalState | ((prev: ChangedFilesModalState) => ChangedFilesModalState)) => void
	readonly setLabelModal: (next: LabelModalState | ((prev: LabelModalState) => LabelModalState)) => void
	readonly editThemeQuery: (transform: (query: string) => string) => void
}

export const useAppKeymap = (i: UseAppKeymapInput): void => {
	useKeymapWiring({
		activeTab: i.activeTab,
		disabled: i.disabled,
		ctxInput: {
			flags: {
				closeModalActive: i.closeModalActive,
				dequeueModalActive: i.dequeueModalActive,
				pullRequestStateModalActive: i.pullRequestStateModalActive,
				mergeModalActive: i.mergeModalActive,
				commentThreadModalActive: i.commentThreadModalActive,
				changedFilesModalActive: i.changedFilesModalActive,
				submitReviewModalActive: i.submitReviewModalActive,
				labelModalActive: i.labelModalActive,
				themeModalActive: i.themeModalActive,
				commentModalActive: i.commentModalActive,
				deleteCommentModalActive: i.deleteCommentModalActive,
				commandPaletteActive: i.commandPaletteActive,
				filterMode: i.filterMode,
				diffFullView: i.diffFullView,
				runsFullView: i.runsFullView,
				detailFullView: i.detailFullView,
				commentsViewActive: i.commentsViewActive,
				textInputActive:
					i.commentModalActive ||
					i.commandPaletteActive ||
					i.changedFilesModalActive ||
					i.submitReviewModalActive ||
					i.labelModalActive ||
					i.filterMode ||
					(i.themeModalActive && i.themeModal.filterMode),
			},
			closeModal: { closeActiveModal: i.closeActiveModal, confirmCloseModal: i.confirmCloseModal },
			dequeueModal: { closeActiveModal: i.closeActiveModal, confirmDequeueModal: i.confirmDequeueModal },
			pullRequestStateModal: {
				closeActiveModal: i.closeActiveModal,
				confirmPullRequestStateChange: i.confirmPullRequestStateChange,
				movePullRequestStateSelection: i.movePullRequestStateSelection,
			},
			mergeModal: {
				mergeModal: i.mergeModal,
				cancelOrCloseMergeModal: i.cancelOrCloseMergeModal,
				confirmMergeAction: i.confirmMergeAction,
				cycleMergeMethod: i.cycleMergeMethod,
				moveMergeSelection: i.moveMergeSelection,
			},
			commentThreadModal: { halfPage: i.halfPage, closeActiveModal: i.closeActiveModal, openDiffCommentModal: i.openDiffCommentModal, scrollCommentThread: i.scrollCommentThread },
			changedFilesModal: {
				hasResults: i.changedFileResultsLength > 0,
				closeActiveModal: i.closeActiveModal,
				selectChangedFile: i.selectChangedFile,
				moveChangedFileSelection: i.moveChangedFileSelection,
			},
			submitReviewModal: {
				submitReviewModal: i.submitReviewModal,
				closeActiveModal: i.closeActiveModal,
				setSubmitReviewModal: i.setSubmitReviewModal,
				confirmSubmitReview: i.confirmSubmitReview,
				editSubmitReview: i.editSubmitReview,
				moveSubmitReviewActionSelection: i.moveSubmitReviewActionSelection,
			},
			labelModal: { closeActiveModal: i.closeActiveModal, toggleLabelAtIndex: i.toggleLabelAtIndex, moveLabelSelection: i.moveLabelSelection },
			themeModal: {
				themeModal: i.themeModal,
				closeThemeModal: i.closeThemeModal,
				updateThemeQuery: i.updateThemeQuery,
				toggleThemeMode: i.toggleThemeMode,
				toggleThemeTone: i.toggleThemeTone,
				moveThemeSelection: i.moveThemeSelection,
			},
			commentModal: { closeActiveModal: i.closeActiveModal },
			deleteCommentModal: { closeActiveModal: i.closeActiveModal, confirmDeleteComment: i.confirmDeleteComment },
			commandPalette: {
				closeActiveModal: i.closeActiveModal,
				selectedCommand: i.commandPaletteSelectedCommand,
				runCommandPaletteCommand: i.runCommandPaletteCommand,
				moveCommandPaletteSelection: i.moveCommandPaletteSelection,
			},
			filterModeCtx: {
				cancelFilter: () => {
					i.setFilterDraft(i.filterQuery)
					i.setFilterMode(false)
				},
				commitFilter: () => {
					i.setFilterQuery(i.filterDraft)
					i.setFilterMode(false)
				},
			},
			diff: {
				halfPage: i.halfPage,
				diffCommentRangeActive: i.diffCommentRangeActive,
				setDiffCommentRangeStartIndex: i.setDiffCommentRangeStartIndex,
				runCommandById: i.runCommandById,
				openSelectedDiffComment: i.openSelectedDiffComment,
				moveDiffCommentAnchor: i.moveDiffCommentAnchor,
				moveDiffCommentToBoundary: i.moveDiffCommentToBoundary,
				alignSelectedDiffCommentAnchor: i.alignSelectedDiffCommentAnchor,
				selectDiffCommentSide: i.selectDiffCommentSide,
			},
			runs: i.runsViewCtx,
			detail: {
				halfPage: i.halfPage,
				scrollDetailFullViewBy: i.scrollDetailFullViewBy,
				scrollDetailFullViewTo: i.scrollDetailFullViewTo,
				runCommandById: i.runCommandById,
			},
			commentsView: {
				halfPage: i.halfPage,
				visibleCount: i.commentsRowCount,
				canEditSelected: canEditComment(i.selectedOrderedComment, i.username),
				moveCommentsSelection: i.moveCommentsSelection,
				setCommentsSelection: i.setCommentsSelection,
				closeCommentsView: i.closeCommentsView,
				openSelectedCommentInBrowser: i.openSelectedCommentInBrowser,
				refreshSelectedComments: i.refreshSelectedComments,
				confirmCommentSelection: i.confirmCommentSelection,
				runCommandById: i.runCommandById,
			},
			listNav: {
				halfPage: i.halfPage,
				visibleCount: i.visiblePullRequestsLength,
				hasFilter: i.filterQuery.length > 0,
				surfaces: i.workspaceTabSurfaces,
				canScrollDetailPreview: i.selectedPullRequest !== null,
				canDequeueSelected: i.selectedPullRequest?.mergeQueue !== undefined,
				runCommandById: i.runCommandById,
				openSelection: () => {
					if (i.loadMoreRowSelected) i.loadMorePullRequests()
					else i.runCommandById("detail.open")
				},
				switchQueueMode: i.switchQueueMode,
				switchWorkspaceSurface: i.switchWorkspaceSurface,
				cycleWorkspaceSurface: i.cycleWorkspaceSurface,
				scrollDetailPreviewBy: i.scrollDetailPreviewBy,
				scrollDetailPreviewTo: i.scrollDetailPreviewTo,
				stepSelected: i.stepSelected,
				stepSelectedUp: i.stepSelectedUp,
				stepSelectedDown: i.stepSelectedDown,
				stepSelectedUpWrap: i.stepSelectedUpWrap,
				stepSelectedDownWithLoadMore: i.stepSelectedDownWithLoadMore,
				moveSelectedToPreviousGroup: i.moveSelectedToPreviousGroup,
				moveSelectedToNextGroup: i.moveSelectedToNextGroup,
				setSelected: (index) => i.setSelectedIndex(index),
			},
			openCommandPalette: () => i.runCommandById("command.open"),
			handleQuitOrClose: i.handleQuitOrClose,
		},
		textInput: {
			commandPaletteActive: i.commandPaletteActive,
			themeModalActive: i.themeModalActive,
			commentModalActive: i.commentModalActive,
			submitReviewModalActive: i.submitReviewModalActive,
			changedFilesModalActive: i.changedFilesModalActive,
			labelModalActive: i.labelModalActive,
			filterMode: i.filterMode,
			themeModal: i.themeModal,
			submitReviewModal: i.submitReviewModal,
			workspaceTabSurfaces: i.workspaceTabSurfaces,
			switchWorkspaceSurface: i.switchWorkspaceSurface,
			setCommandPalette: i.setCommandPalette,
			setChangedFilesModal: i.setChangedFilesModal,
			setLabelModal: i.setLabelModal,
			setFilterDraft: i.setFilterDraft,
			editThemeQuery: i.editThemeQuery,
			editSubmitReview: i.editSubmitReview,
		},
	})
}
