import { useAtomSet } from "@effect/atom-react"
import { useCallback } from "react"
import { noticeAtom, toastsAtom, type ToastTone } from "./atoms.js"
import { createToastItem, enqueueToast } from "./toasts.js"

export type FlashNotice = (message: string, tone?: ToastTone) => void

export const useFlashNotice = (): FlashNotice => {
	const setToasts = useAtomSet(toastsAtom)
	const setNotice = useAtomSet(noticeAtom)

	return useCallback(
		(message: string, tone?: ToastTone) => {
			const item = createToastItem(message, tone === undefined ? undefined : { tone })
			if (!item) return
			setToasts((current) => enqueueToast(current, item))
			setNotice(message.trim())
		},
		[setToasts, setNotice],
	)
}
