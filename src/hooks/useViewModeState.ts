import { useAtom, useAtomSet } from "@effect/atom-react"
import { commentsViewSelectionAtom } from "../ui/comments/atoms.js"
import { detailScrollOffsetAtom } from "../ui/detail/atoms.js"
import { viewModeAtom } from "../workspace/viewMode.js"

export const useViewModeState = () => {
	const [viewMode, setViewMode] = useAtom(viewModeAtom)
	const setDetailScrollOffset = useAtomSet(detailScrollOffsetAtom)
	const [commentsViewSelection, setCommentsViewSelection] = useAtom(commentsViewSelectionAtom)
	return { viewMode, setViewMode, setDetailScrollOffset, commentsViewSelection, setCommentsViewSelection }
}
