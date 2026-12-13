import type { TerminalColors } from "@opentui/core"
import { isHexColor } from "./ui/colors.js"

export interface SystemThemeReloadConfig {
	readonly debounceMs: number
	readonly readTimeoutMs: number
	readonly maxAttempts: number
	readonly retryDelayMs: number
}

export const DEFAULT_SYSTEM_THEME_RELOAD_CONFIG: SystemThemeReloadConfig = {
	debounceMs: 200,
	readTimeoutMs: 500,
	maxAttempts: 4,
	retryDelayMs: 200,
}

export type SystemThemeReloadEvent =
	| { readonly kind: "request"; readonly epoch: number }
	| { readonly kind: "debounce-fire"; readonly epoch: number }
	| {
			readonly kind: "attempt"
			readonly epoch: number
			readonly attempt: number
			readonly complete: boolean
			readonly changed: boolean
			readonly signature: string | null
	  }
	| { readonly kind: "applied"; readonly epoch: number; readonly attempt: number; readonly signature: string }
	| {
			readonly kind: "skipped"
			readonly epoch: number
			readonly reason: "disabled" | "cancelled" | "incomplete" | "unchanged"
			readonly attempts: number
	  }
	| { readonly kind: "error"; readonly epoch: number; readonly error: unknown }

export interface SystemThemeReloadDeps {
	readonly readPalette: (timeoutMs: number) => Promise<TerminalColors>
	readonly applyColors: (colors: TerminalColors) => void
	readonly notify: () => void
	readonly isAutoReloadEnabled: () => Promise<boolean>
	readonly setTimer: (fn: () => void, ms: number) => unknown
	readonly clearTimer: (handle: unknown) => void
	readonly delay: (ms: number) => Promise<void>
	readonly config?: Partial<SystemThemeReloadConfig>
	readonly onEvent?: (event: SystemThemeReloadEvent) => void
}

export interface SystemThemeReloadRequestOptions {
	readonly maxAttempts?: number
	readonly debounceMs?: number
}

export interface SystemThemeReloader {
	loadInitial(): Promise<void>
	requestReload(): void
	requestRefresh(options?: SystemThemeReloadRequestOptions): void
	applyExternalPalette(colors: TerminalColors): boolean
	primeBaseline(): Promise<void>
	dispose(): void
}

export const paletteSignature = (colors: TerminalColors): string =>
	[colors.defaultForeground ?? "", colors.defaultBackground ?? "", ...colors.palette.slice(0, 16).map((slot) => slot ?? "")].join("|")

export const hasCompletePalette = (colors: TerminalColors): boolean =>
	isHexColor(colors.defaultForeground) && isHexColor(colors.defaultBackground) && colors.palette.length >= 16 && colors.palette.slice(0, 16).every(isHexColor)

export const hasUsablePalette = (colors: TerminalColors): boolean => isHexColor(colors.defaultForeground) || isHexColor(colors.defaultBackground) || colors.palette.some(isHexColor)

export const createSystemThemeReloader = (deps: SystemThemeReloadDeps): SystemThemeReloader => {
	const config = { ...DEFAULT_SYSTEM_THEME_RELOAD_CONFIG, ...deps.config }
	let epoch = 0
	let disposed = false
	let readingPalette = false
	let debounceHandle: unknown = null
	let lastAppliedSignature: string | null = null

	const emit = (event: SystemThemeReloadEvent) => {
		if (deps.onEvent) deps.onEvent(event)
	}

	const cancelDebounce = () => {
		if (debounceHandle !== null) {
			deps.clearTimer(debounceHandle)
			debounceHandle = null
		}
	}

	const readPaletteGuarded = async () => {
		readingPalette = true
		try {
			return await deps.readPalette(config.readTimeoutMs)
		} finally {
			readingPalette = false
		}
	}

	const applyPalette = (palette: TerminalColors, signature: string | null, epochToken: number, attempt: number) => {
		if (signature !== null) lastAppliedSignature = signature
		deps.applyColors(palette)
		deps.notify()
		emit({ kind: "applied", epoch: epochToken, attempt, signature: signature ?? paletteSignature(palette) })
	}

	const runAttempts = async (token: number, isCancelled: () => boolean, options: { readonly maxAttempts: number; readonly allowPartialFallback: boolean }) => {
		let lastUsable: TerminalColors | null = null

		for (let attempt = 1; attempt <= options.maxAttempts; attempt++) {
			const palette = await readPaletteGuarded()
			if (isCancelled()) {
				emit({ kind: "skipped", epoch: token, reason: "cancelled", attempts: attempt })
				return
			}

			const complete = hasCompletePalette(palette)
			const signature = complete ? paletteSignature(palette) : null
			const changed = signature !== null && signature !== lastAppliedSignature
			emit({ kind: "attempt", epoch: token, attempt, complete, changed, signature })

			if (complete && changed && signature !== null) {
				applyPalette(palette, signature, token, attempt)
				return
			}

			if (hasUsablePalette(palette)) {
				lastUsable = palette
			}

			if (attempt < options.maxAttempts) {
				await deps.delay(config.retryDelayMs)
				if (isCancelled()) {
					emit({ kind: "skipped", epoch: token, reason: "cancelled", attempts: attempt })
					return
				}
			}
		}

		if (options.allowPartialFallback && lastAppliedSignature === null && lastUsable !== null) {
			applyPalette(lastUsable, null, token, options.maxAttempts)
			return
		}

		const reason = lastAppliedSignature === null ? "incomplete" : "unchanged"
		emit({ kind: "skipped", epoch: token, reason, attempts: options.maxAttempts })
	}

	const runReload = async (token: number, options: { readonly requireAutoReload: boolean; readonly maxAttempts: number; readonly allowPartialFallback: boolean }) => {
		const isCancelled = () => disposed || token !== epoch

		if (options.requireAutoReload) {
			const enabled = await deps.isAutoReloadEnabled()
			if (isCancelled()) {
				emit({ kind: "skipped", epoch: token, reason: "cancelled", attempts: 0 })
				return
			}
			if (!enabled) {
				emit({ kind: "skipped", epoch: token, reason: "disabled", attempts: 0 })
				return
			}
		}

		await runAttempts(token, isCancelled, {
			maxAttempts: options.maxAttempts,
			allowPartialFallback: options.allowPartialFallback,
		})
	}

	const scheduleReload = (options: { readonly requireAutoReload: boolean; readonly maxAttempts: number; readonly debounceMs: number; readonly allowPartialFallback: boolean }) => {
		if (disposed) return
		epoch += 1
		const token = epoch
		emit({ kind: "request", epoch: token })
		cancelDebounce()
		debounceHandle = deps.setTimer(() => {
			debounceHandle = null
			emit({ kind: "debounce-fire", epoch: token })
			void runReload(token, {
				requireAutoReload: options.requireAutoReload,
				maxAttempts: options.maxAttempts,
				allowPartialFallback: options.allowPartialFallback,
			}).catch((error) => emit({ kind: "error", epoch: token, error }))
		}, options.debounceMs)
	}

	return {
		async loadInitial() {
			if (disposed) return
			await runAttempts(0, () => disposed || lastAppliedSignature !== null, {
				maxAttempts: config.maxAttempts,
				allowPartialFallback: true,
			})
		},
		async primeBaseline() {
			if (!(await deps.isAutoReloadEnabled())) return
			const palette = await readPaletteGuarded()
			if (hasCompletePalette(palette)) {
				lastAppliedSignature = paletteSignature(palette)
			}
		},
		requestReload() {
			scheduleReload({
				requireAutoReload: true,
				maxAttempts: config.maxAttempts,
				debounceMs: config.debounceMs,
				allowPartialFallback: false,
			})
		},
		requestRefresh(options) {
			scheduleReload({
				requireAutoReload: false,
				maxAttempts: options?.maxAttempts ?? 1,
				debounceMs: options?.debounceMs ?? config.debounceMs,
				allowPartialFallback: lastAppliedSignature === null,
			})
		},
		applyExternalPalette(palette) {
			if (disposed || readingPalette || !hasCompletePalette(palette)) return false
			const signature = paletteSignature(palette)
			if (signature === lastAppliedSignature) return false
			applyPalette(palette, signature, epoch, 1)
			return true
		},
		dispose() {
			disposed = true
			cancelDebounce()
			epoch += 1
		},
	}
}
