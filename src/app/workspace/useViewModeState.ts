import { useAtom, useAtomSet } from "@effect/atom-react"
import { commentsViewSelectionAtom } from "../../features/pullRequests/comments/atoms.js"
import { detailScrollOffsetAtom } from "../../features/pullRequests/detail/atoms.js"
import { viewModeAtom } from "./viewMode.js"

export const useViewModeState = () => {
	const [viewMode, setViewMode] = useAtom(viewModeAtom)
	const setDetailScrollOffset = useAtomSet(detailScrollOffsetAtom)
	const [commentsViewSelection, setCommentsViewSelection] = useAtom(commentsViewSelectionAtom)
	return { viewMode, setViewMode, setDetailScrollOffset, commentsViewSelection, setCommentsViewSelection }
}
