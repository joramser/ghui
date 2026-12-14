import { viewModeAtom } from "../workspace/viewMode.js"
import * as Atom from "effect/reactivity/Atom"
import type { PullRequestUserQueueMode } from "../../features/pullRequests/model/domain.js"
import { type PullRequestView, viewEquals, viewLabel } from "../../features/pullRequests/model/pullRequestViews.js"
import { selectedCommentSubjectAtom } from "../../features/pullRequests/comments/atoms.js"
import { diffReadyAtom } from "../../features/pullRequests/diff/atoms.js"
import { filterModeAtom, filterQueryAtom } from "../../features/pullRequests/filter/atoms.js"
import {
	activeViewAtom,
	isLoadingMorePullRequestsAtom,
	loadedPullRequestCountAtom,
	pullRequestLoadMoreSlotAvailableAtom,
	pullRequestStatusAtom,
	selectedPullRequestAtom,
} from "../../features/pullRequests/atoms.js"
import { commandRuntimeAtom } from "./runtimeAtom.js"

export const noPullRequestReasonAtom = Atom.make((get): string | null => (get(selectedPullRequestAtom) ? null : "Select a pull request first."))

export const noOpenPullRequestReasonAtom = Atom.make((get): string | null => {
	const pr = get(selectedPullRequestAtom)
	if (pr) return pr.state === "open" ? null : "Pull request is not open."
	return "Select a pull request first."
})

export const notInMergeQueueReasonAtom = Atom.make((get): string | null => {
	const pr = get(selectedPullRequestAtom)
	if (!pr) return "Select a pull request first."
	return pr.mergeQueue ? null : "Pull request is not in a merge queue."
})

export const noSelectedItemReasonAtom = noPullRequestReasonAtom

export const filterClearDisabledReasonAtom = Atom.make((get) => (get(filterQueryAtom).length > 0 || get(filterModeAtom) ? null : "No filter is active."))

export const detailCloseDisabledReasonAtom = Atom.make((get) => (get(viewModeAtom) === "detail" ? null : "Details view is not open."))

export const diffOpenRequiredReasonAtom = Atom.make((get) => (get(viewModeAtom) === "diff" ? null : "Open a diff first."))

export const diffCloseDisabledReasonAtom = Atom.make((get) => (get(viewModeAtom) === "diff" ? null : "Diff view is not open."))

export const runsCloseDisabledReasonAtom = Atom.make((get) => (get(viewModeAtom) === "runs" ? null : "Runs view is not open."))

export const pullRequestRefreshTitleAtom = Atom.make((get) => (get(pullRequestStatusAtom) === "error" ? "Retry loading pull requests" : "Refresh pull requests"))

export const selectedPullRequestLabelAtom = Atom.make((get) => {
	const pr = get(selectedPullRequestAtom)
	return pr ? `#${pr.number} ${pr.repository}` : "No pull request selected"
})

export const selectedItemLabelAtom = selectedPullRequestLabelAtom

export { selectedCommentSubjectAtom }

export const loadMoreDisabledReasonAtom = Atom.make((get) => {
	if (get(isLoadingMorePullRequestsAtom)) return "Already loading more pull requests."
	if (!get(pullRequestLoadMoreSlotAvailableAtom)) return "No more pull requests available in this view."
	return null
})

export const loadMoreSubtitleAtom = Atom.make((get) => `${get(loadedPullRequestCountAtom)} loaded`)

// === Diff cluster ===
export const diffReadyReasonAtom = Atom.make((get): string | null => {
	const pr = get(selectedPullRequestAtom)
	if (!pr) return get(noPullRequestReasonAtom)
	return get(diffReadyAtom) ? null : "Load the diff before running this command."
})

export const diffOpenReadyReasonAtom = Atom.make((get): string | null => {
	if (get(viewModeAtom) !== "diff") return "Open a diff first."
	return get(diffReadyReasonAtom)
})

export const diffReloadDisabledReasonAtom = Atom.make((get) => (get(viewModeAtom) === "diff" && get(selectedPullRequestAtom) ? null : "Open a pull request diff first."))

export const selectedDiffLineReasonAtom = Atom.make((get): string | null => {
	const upstream = get(diffOpenReadyReasonAtom)
	if (upstream !== null) return upstream
	return get(commandRuntimeAtom).selectedDiffCommentAnchorLabel ? null : "No diff line selected."
})

export const diffThreadReasonAtom = Atom.make((get): string | null => {
	const upstream = get(diffOpenReadyReasonAtom)
	if (upstream !== null) return upstream
	return get(commandRuntimeAtom).hasDiffCommentThreads ? null : "No diff comments loaded."
})

export const changedFilesReasonAtom = Atom.make((get): string | null => {
	const upstream = get(diffOpenReadyReasonAtom)
	if (upstream !== null) return upstream
	return get(commandRuntimeAtom).readyDiffFileCount > 0 ? null : "No changed files loaded."
})

export const diffFileSubtitleAtom = Atom.make((get) => {
	const { readyDiffFileCount, diffFileIndex } = get(commandRuntimeAtom)
	return readyDiffFileCount > 0 ? `${diffFileIndex + 1}/${readyDiffFileCount}` : "No diff files loaded"
})

export const changedFilesSubtitleAtom = Atom.make((get) => {
	const { readyDiffFileCount } = get(commandRuntimeAtom)
	return readyDiffFileCount > 0 ? `${readyDiffFileCount} changed files` : "No diff files loaded"
})

export const diffThreadSubtitleAtom = Atom.make((get) => {
	const { hasDiffCommentThreads } = get(commandRuntimeAtom)
	return hasDiffCommentThreads ? "Jump to the next commented line" : "No diff comments loaded"
})

export const diffOpenCommentTargetTitleAtom = Atom.make((get) =>
	get(commandRuntimeAtom).selectedDiffCommentThreadCount > 0 ? "Open selected diff thread" : "Comment on selected diff line",
)

export const diffToggleRangeTitleAtom = Atom.make((get) => (get(commandRuntimeAtom).diffRangeActive ? "Clear diff comment range" : "Start diff comment range"))

export const diffCommentAnchorSubtitleAtom = Atom.make((get) => get(commandRuntimeAtom).selectedDiffCommentAnchorLabel ?? "No diff line selected")

// === Comment cluster ===
export const selectedCommentReasonAtom = Atom.make((get): string | null => {
	const upstream = get(noSelectedItemReasonAtom)
	if (upstream !== null) return upstream
	if (get(viewModeAtom) !== "comments") return "Open comments first."
	return get(commandRuntimeAtom).hasSelectedComment ? null : "No comment selected."
})

export const ownCommentReasonAtom = Atom.make((get): string | null => {
	const upstream = get(selectedCommentReasonAtom)
	if (upstream !== null) return upstream
	return get(commandRuntimeAtom).canEditSelectedComment ? null : "Only your own (synced) comments can be edited or deleted."
})

// === View switches ===
const queueViewFor = (mode: PullRequestUserQueueMode): PullRequestView => ({ _tag: "Queue", mode, repository: null })

export const queueViewAlreadyActiveReasonAtom = (mode: PullRequestUserQueueMode): Atom.Atom<string | null> =>
	Atom.make((get) => (viewEquals(get(activeViewAtom), queueViewFor(mode)) ? "Already showing this view." : null))

export const queueViewSubtitleAtom = (mode: PullRequestUserQueueMode): Atom.Atom<string> =>
	Atom.make((get) => (viewEquals(get(activeViewAtom), queueViewFor(mode)) ? "Already showing this view" : "Switch pull request view"))

export const queueViewTitleFor = (mode: PullRequestUserQueueMode): string => `Show ${viewLabel(queueViewFor(mode))} view`
