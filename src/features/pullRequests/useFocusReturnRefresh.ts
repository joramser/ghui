import { type RefObject } from "react"
import { useTerminalFocus } from "../../ui/useTerminalFocus.js"
import { useIdleRefresh } from "./useIdleRefresh.js"

export const FOCUS_RETURN_REFRESH_MIN_MS = 60_000
export const FOCUSED_IDLE_REFRESH_MS = 5 * 60_000
export const AUTO_REFRESH_JITTER_MS = 10_000

interface RendererFocusEvents {
	on: (event: "focus" | "blur", handler: () => void) => void
	off: (event: "focus" | "blur", handler: () => void) => void
}

export interface UseFocusReturnRefreshInput {
	readonly renderer: RendererFocusEvents
	readonly lastRefreshAtRef: RefObject<number>
	readonly refreshGeneration: number | undefined
	readonly focusReturnMinMs: number
	readonly idleAfterMs: number
	readonly jitterMs: number
	readonly onRefresh: (minimumAgeMs: number) => void
}

export interface UseFocusReturnRefreshResult {
	readonly terminalFocused: boolean
	readonly terminalFocusedRef: RefObject<boolean>
}

/**
 * Bundles the two auto-refresh behaviours:
 *   - refresh when the terminal regains focus after a blur (debounced by min age)
 *   - refresh after an idle period while focused (with jitter)
 *
 * Callers get back the focus state in both reactive (`terminalFocused`) and
 * ref (`terminalFocusedRef`) flavours.
 */
export const useFocusReturnRefresh = ({
	renderer,
	lastRefreshAtRef,
	refreshGeneration,
	focusReturnMinMs,
	idleAfterMs,
	jitterMs,
	onRefresh,
}: UseFocusReturnRefreshInput): UseFocusReturnRefreshResult => {
	const { terminalFocused, terminalFocusedRef } = useTerminalFocus({
		renderer,
		onFocusReturn: () => onRefresh(focusReturnMinMs),
	})

	useIdleRefresh({
		enabled: terminalFocused,
		lastRefreshAtRef,
		idleAfterMs,
		jitterMs,
		onRefresh,
		refreshGeneration,
	})

	return { terminalFocused, terminalFocusedRef }
}
