import { Effect } from "effect"
import * as Atom from "effect/reactivity/Atom"
import { trimCell } from "../../ui/primitives.js"
import { DEFAULT_TOAST_DURATION_MS, ERROR_TOAST_DURATION_MS, MAX_VISIBLE_TOASTS, noticeAtom, toastsAtom, type ToastItem, type ToastTone } from "./atoms.js"

const ERROR_MESSAGE_RE = /^(?:refresh failed|failed to\b|can't\b|cannot\b|unable to\b|error:)/i
const CHECKMARK_PREFIX_RE = /^✓\s+/

let nextId = 1

export const nextToastId = (): number => nextId++

export const inferToastTone = (message: string): ToastTone => {
	const trimmed = message.trim()
	if (CHECKMARK_PREFIX_RE.test(trimmed)) return "success"
	if (ERROR_MESSAGE_RE.test(trimmed)) return "error"
	return "info"
}

export const normalizeToastMessage = (message: string, tone: ToastTone): string => {
	const collapsed = message.replace(/\s+/g, " ").trim()
	if (tone === "success") return collapsed.replace(CHECKMARK_PREFIX_RE, "")
	return collapsed
}

export const defaultDurationForTone = (tone: ToastTone): number => (tone === "error" ? ERROR_TOAST_DURATION_MS : DEFAULT_TOAST_DURATION_MS)

export const createToastItem = (
	message: string,
	options?: {
		readonly id?: number
		readonly tone?: ToastTone
		readonly durationMs?: number
	},
): ToastItem | null => {
	const trimmed = message.trim()
	if (trimmed.length === 0) return null
	const tone = options?.tone ?? inferToastTone(trimmed)
	const normalized = normalizeToastMessage(trimmed, tone)
	if (normalized.length === 0) return null
	return {
		id: options?.id ?? nextToastId(),
		message: normalized,
		tone,
		durationMs: options?.durationMs ?? defaultDurationForTone(tone),
	}
}

export const enqueueToast = (toasts: readonly ToastItem[], item: ToastItem, maxVisible = MAX_VISIBLE_TOASTS): readonly ToastItem[] => {
	const deduped = toasts.filter((existing) => !(existing.message === item.message && existing.tone === item.tone))
	const next = [...deduped, item]
	return next.length > maxVisible ? next.slice(next.length - maxVisible) : next
}

export const dismissToastById = (toasts: readonly ToastItem[], id: number): readonly ToastItem[] => toasts.filter((toast) => toast.id !== id)

export const pushToastEffect = (message: string, tone?: ToastTone) =>
	Effect.gen(function* () {
		const item = createToastItem(message, tone === undefined ? undefined : { tone })
		if (!item) return
		yield* Atom.update(toastsAtom, (current) => enqueueToast(current, item))
		yield* Atom.set(noticeAtom, message.trim())
	})

export const TOAST_MAX_WIDTH = 54
export const TOAST_MIN_WIDTH = 22
export const TOAST_MAX_LINES = 3
export const TOAST_RIGHT_MARGIN = 1
// Vertical border (2) + horizontal padding (2) + icon + space (2)
const TOAST_HORIZONTAL_CHROME = 6

export const wrapToastText = (text: string, maxWidth: number, maxLines = TOAST_MAX_LINES): readonly string[] => {
	const width = Math.max(1, maxWidth)
	const words = text.split(/\s+/).filter((word) => word.length > 0)
	if (words.length === 0) return [""]

	const lines: string[] = []
	let current = ""

	const pushWord = (word: string) => {
		if (current.length === 0) {
			if (word.length <= width) {
				current = word
				return
			}
			let offset = 0
			while (offset < word.length) {
				const chunk = word.slice(offset, offset + width)
				offset += width
				if (offset < word.length) lines.push(chunk)
				else current = chunk
			}
			return
		}
		if (current.length + 1 + word.length <= width) {
			current = `${current} ${word}`
			return
		}
		lines.push(current)
		current = ""
		pushWord(word)
	}

	for (const word of words) pushWord(word)
	if (current.length > 0) lines.push(current)

	if (lines.length <= maxLines) return lines
	const head = lines.slice(0, maxLines - 1)
	const remainder = lines.slice(maxLines - 1).join(" ")
	return [...head, trimCell(remainder, width)]
}

export interface ToastCardLayout {
	readonly toast: ToastItem
	readonly lines: readonly string[]
	readonly left: number
	readonly top: number
	readonly width: number
	readonly height: number
	readonly textWidth: number
}

export const computeToastLayouts = (toasts: readonly ToastItem[], terminalWidth: number, terminalHeight: number): readonly ToastCardLayout[] => {
	if (toasts.length === 0 || terminalWidth < 12 || terminalHeight < 6) return []

	const maxCardWidth = Math.min(TOAST_MAX_WIDTH, Math.max(12, terminalWidth - TOAST_RIGHT_MARGIN * 2))
	const minCardWidth = Math.min(maxCardWidth, TOAST_MIN_WIDTH)
	const maxTextWidth = Math.max(1, maxCardWidth - TOAST_HORIZONTAL_CHROME)

	// Footer sits on row `terminalHeight - 1`, pre-footer divider on `terminalHeight - 2`.
	// Leave one breathing row above the divider so cards feel floated, not welded to the bar.
	const minTop = 2
	let cursorBottom = terminalHeight - 3

	const placed: ToastCardLayout[] = []
	for (let index = toasts.length - 1; index >= 0; index--) {
		const toast = toasts[index]!
		const lines = wrapToastText(toast.message, maxTextWidth, TOAST_MAX_LINES)
		const longestLine = lines.reduce((max, line) => Math.max(max, line.length), 0)
		const width = Math.min(maxCardWidth, Math.max(minCardWidth, longestLine + TOAST_HORIZONTAL_CHROME))
		const textWidth = Math.max(1, width - TOAST_HORIZONTAL_CHROME)
		const height = lines.length + 2
		const top = cursorBottom - height
		if (top < minTop) break
		const left = Math.max(0, terminalWidth - TOAST_RIGHT_MARGIN - width)
		placed.push({ toast, lines, left, top, width, height, textWidth })
		cursorBottom = top
	}

	return placed.reverse()
}
