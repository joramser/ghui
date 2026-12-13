import type { ScrollBoxRenderable } from "@opentui/core"
import { useRef, type RefObject } from "react"

export interface ScrollRefs {
	readonly detailScrollRef: RefObject<ScrollBoxRenderable | null>
	readonly detailPreviewScrollRef: RefObject<ScrollBoxRenderable | null>
	readonly diffScrollRef: RefObject<ScrollBoxRenderable | null>
	readonly prListScrollRef: RefObject<ScrollBoxRenderable | null>
	readonly prListScrollPersistedRef: RefObject<number>
	readonly suppressNextDiffCommentScrollRef: RefObject<boolean>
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
