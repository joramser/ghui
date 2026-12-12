import type { ScrollBoxRenderable } from "@opentui/core"
import { useRef, type MutableRefObject } from "react"

export interface ScrollRefs {
	readonly detailScrollRef: MutableRefObject<ScrollBoxRenderable | null>
	readonly detailPreviewScrollRef: MutableRefObject<ScrollBoxRenderable | null>
	readonly diffScrollRef: MutableRefObject<ScrollBoxRenderable | null>
	readonly prListScrollRef: MutableRefObject<ScrollBoxRenderable | null>
	readonly prListScrollPersistedRef: MutableRefObject<number>
	readonly suppressNextDiffCommentScrollRef: MutableRefObject<boolean>
}

export const useScrollRefs = (): ScrollRefs => {
	const detailScrollRef = useRef<ScrollBoxRenderable | null>(null)
	const detailPreviewScrollRef = useRef<ScrollBoxRenderable | null>(null)
	const diffScrollRef = useRef<ScrollBoxRenderable | null>(null)
	const prListScrollRef = useRef<ScrollBoxRenderable | null>(null)
	const prListScrollPersistedRef = useRef(0)
	const suppressNextDiffCommentScrollRef = useRef(false)
	return {
		detailScrollRef,
		detailPreviewScrollRef,
		diffScrollRef,
		prListScrollRef,
		prListScrollPersistedRef,
		suppressNextDiffCommentScrollRef,
	}
}
