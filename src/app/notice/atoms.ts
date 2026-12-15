import * as Atom from "effect/reactivity/Atom"

export type ToastTone = "info" | "success" | "error"

export interface ToastItem {
	readonly id: number
	readonly message: string
	readonly tone: ToastTone
	readonly durationMs: number
}

export const DEFAULT_TOAST_DURATION_MS = 3000
export const ERROR_TOAST_DURATION_MS = 4500
export const MAX_VISIBLE_TOASTS = 3

export const noticeAtom = Atom.make<string | null>(null)
export const toastsAtom = Atom.make<readonly ToastItem[]>([])
