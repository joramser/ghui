import { useKeymap } from "@ghui/keymap/react"
import type { KeySubscribe } from "@ghui/keymap/react"
import type { WorkspaceTab } from "../workspaceSurfaces.js"
import { useLayoutEffect, useMemo } from "react"
import { appKeymap, inListMode } from "../keymap/all.js"
import { buildAppCtx, type BuildAppCtxInput } from "../keymap/contexts/appCtx.js"
import { useOpenTuiSubscribe } from "../keyboard/opentuiAdapter.js"
import { useTextInputDispatcher, type UseTextInputDispatcherInput } from "../ui/useTextInputDispatcher.js"

export interface UseKeymapWiringInput {
	readonly activeTab: WorkspaceTab
	readonly disabled: boolean
	readonly ctxInput: BuildAppCtxInput
	readonly textInput: Omit<UseTextInputDispatcherInput, "disabled" | "listMode">
}

/**
 * Builds the keymap context, binds the renderer's input stream to the
 * keymap, and routes per-modal text input — three calls that always
 * fire together. Lifts ~140 lines of orchestration out of App.tsx;
 * App.tsx now hands over two named bundles and lets this hook wire
 * them up.
 */
export const useKeymapWiring = ({ activeTab, disabled, ctxInput, textInput }: UseKeymapWiringInput): void => {
	const subscribe = useOpenTuiSubscribe()
	const gatedSubscribe = useMemo<KeySubscribe>(() => (handler) => subscribe((stroke) => disabled || handler(stroke)), [disabled, subscribe])
	const ctx = buildAppCtx(ctxInput)
	const dispatcher = useKeymap(appKeymap, ctx, gatedSubscribe)
	// A numeric tab shortcut must not become a movement count in the new tab.
	useLayoutEffect(() => dispatcher.clearPending(), [dispatcher, activeTab])
	useTextInputDispatcher({ ...textInput, disabled, listMode: inListMode(ctx) })
}
