import { useAtom } from "@effect/atom-react"
import { useCallback, useEffect, useRef } from "react"
import { noticeAtom, toastsAtom, type ToastItem } from "./atoms.js"
import { createToastItem, dismissToastById, enqueueToast, normalizeToastMessage } from "./toasts.js"

export interface ToastManager {
	readonly toasts: readonly ToastItem[]
	readonly dismissToast: (id: number) => void
	readonly clearToasts: () => void
}

export const useToastManager = (): ToastManager => {
	const [toasts, setToasts] = useAtom(toastsAtom)
	const [notice, setNotice] = useAtom(noticeAtom)
	const timersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map())
	const lastSyncedNoticeRef = useRef<string | null>(null)
	const hadToastsRef = useRef(false)

	const dismissToast = useCallback(
		(id: number) => {
			const existing = timersRef.current.get(id)
			if (existing !== undefined) {
				globalThis.clearTimeout(existing)
				timersRef.current.delete(id)
			}
			setToasts((current) => dismissToastById(current, id))
		},
		[setToasts],
	)

	const clearToasts = useCallback(() => {
		for (const handle of timersRef.current.values()) {
			globalThis.clearTimeout(handle)
		}
		timersRef.current.clear()
		lastSyncedNoticeRef.current = null
		hadToastsRef.current = false
		setToasts([])
		setNotice(null)
	}, [setToasts, setNotice])

	// Fallback sync: if external code sets `noticeAtom` directly instead of calling
	// `flashNotice` or `pushToastEffect`, still surface it as a toast.
	useEffect(() => {
		if (notice === null) {
			lastSyncedNoticeRef.current = null
			return
		}
		if (notice === lastSyncedNoticeRef.current) return
		lastSyncedNoticeRef.current = notice
		setToasts((current) => {
			const latest = current[current.length - 1]
			if (latest && latest.message === normalizeToastMessage(notice, latest.tone)) return current
			const item = createToastItem(notice)
			if (!item) return current
			return enqueueToast(current, item)
		})
	}, [notice, setToasts])

	// Keep `noticeAtom` cleared once all toasts have dismissed/expired.
	useEffect(() => {
		if (toasts.length > 0) {
			hadToastsRef.current = true
			return
		}
		if (hadToastsRef.current) {
			hadToastsRef.current = false
			lastSyncedNoticeRef.current = null
			setNotice(null)
		}
	}, [toasts.length, setNotice])

	// Schedule per-toast auto-dismissal timers and cancel timers for removed toasts.
	useEffect(() => {
		const activeIds = new Set(toasts.map((toast) => toast.id))
		for (const [id, handle] of timersRef.current) {
			if (!activeIds.has(id)) {
				globalThis.clearTimeout(handle)
				timersRef.current.delete(id)
			}
		}
		for (const toast of toasts) {
			if (timersRef.current.has(toast.id)) continue
			const handle = globalThis.setTimeout(() => {
				timersRef.current.delete(toast.id)
				setToasts((current) => dismissToastById(current, toast.id))
			}, toast.durationMs)
			timersRef.current.set(toast.id, handle)
		}
	}, [toasts, setToasts])

	useEffect(
		() => () => {
			for (const handle of timersRef.current.values()) {
				globalThis.clearTimeout(handle)
			}
			timersRef.current.clear()
		},
		[],
	)

	return { toasts, dismissToast, clearToasts }
}
