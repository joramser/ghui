import { useAtomValue } from "@effect/atom-react"
import { useMemo } from "react"
import type { PullRequestComment, PullRequestItem, PullRequestLabel } from "../../features/pullRequests/model/domain.js"
import type { DetailCommentsStatus } from "../../features/pullRequests/detail/DetailsPane.js"
import {
	selectedCommentKeyAtom,
	selectedCommentsAtom,
	selectedCommentsLoadStateAtom,
	selectedCommentsStatusAtom,
	selectedCommentSubjectAtom,
	selectedItemLabelsAtom,
} from "../../features/pullRequests/comments/atoms.js"
import type { CommentLoadState } from "../../features/pullRequests/comments/loadState.js"
import type { DiffFilePatch, DiffView } from "../../features/pullRequests/diff/diff.js"
import { readyDiffFilesAtom } from "../../features/pullRequests/diff/atoms.js"
import { filterChangedFiles } from "../../features/pullRequests/diff/fileSearch.js"

export interface UseSelectionDerivationsInput {
	readonly diffRenderView: DiffView
	readonly contentWidth: number
	readonly changedFilesModalActive: boolean
	readonly changedFilesQuery: string
}

export interface SelectionDerivations {
	readonly selectedCommentSubject: PullRequestItem | null
	readonly selectedCommentKey: string | null
	readonly selectedItemLabels: readonly PullRequestLabel[]
	readonly selectedComments: readonly PullRequestComment[]
	readonly selectedCommentsStatus: DetailCommentsStatus
	readonly selectedCommentsLoadState: CommentLoadState
	readonly effectiveDiffRenderView: DiffView
	readonly readyDiffFiles: readonly DiffFilePatch[]
	readonly changedFileResults: ReturnType<typeof filterChangedFiles>
}

export const useSelectionDerivations = ({ diffRenderView, contentWidth, changedFilesModalActive, changedFilesQuery }: UseSelectionDerivationsInput): SelectionDerivations => {
	const selectedCommentSubject = useAtomValue(selectedCommentSubjectAtom)
	const selectedCommentKey = useAtomValue(selectedCommentKeyAtom)
	const selectedItemLabels = useAtomValue(selectedItemLabelsAtom)
	const selectedComments = useAtomValue(selectedCommentsAtom)
	const selectedCommentsStatus = useAtomValue(selectedCommentsStatusAtom)
	const selectedCommentsLoadState = useAtomValue(selectedCommentsLoadStateAtom)
	const readyDiffFiles = useAtomValue(readyDiffFilesAtom)

	const effectiveDiffRenderView: DiffView = contentWidth >= 100 ? diffRenderView : "unified"
	const changedFileResults = useMemo(
		() => (changedFilesModalActive ? filterChangedFiles(readyDiffFiles, changedFilesQuery) : []),
		[changedFilesModalActive, readyDiffFiles, changedFilesQuery],
	)
	return {
		selectedCommentSubject,
		selectedCommentKey,
		selectedItemLabels,
		selectedComments,
		selectedCommentsStatus,
		selectedCommentsLoadState,
		effectiveDiffRenderView,
		readyDiffFiles,
		changedFileResults,
	}
}
