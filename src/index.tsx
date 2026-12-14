#!/usr/bin/env bun

import { addDefaultParsers, createCliRenderer } from "@opentui/core"
import { createRoot, useRenderer, useTerminalDimensions } from "@opentui/react"
import { Effect } from "effect"
import { appendFile } from "node:fs/promises"
import { useEffect, useState } from "react"
import { errorMessage } from "./errors.js"
import { createSystemThemeReloader, type SystemThemeReloadEvent } from "./preferences/systemThemeReload.js"
import { setTuiSuspender } from "./tuiSuspension.js"
import { loadStoredSystemThemeAutoReload } from "./preferences/themeStore.js"
import { colors, getActiveThemeId, setSystemThemeColors } from "./preferences/colors.js"
import { LoadingLogoPane } from "./ui/LoadingLogo.js"
import { SPINNER_INTERVAL_MS } from "./ui/spinner.js"

process.env.OTUI_USE_ALTERNATE_SCREEN = "true"

const addGhUiParsers = () =>
	addDefaultParsers([
		{
			filetype: "bash",
			aliases: ["sh", "shell", "zsh", "ksh"],
			wasm: "https://github.com/tree-sitter/tree-sitter-bash/releases/download/v0.25.1/tree-sitter-bash.wasm",
			queries: {
				highlights: ["https://raw.githubusercontent.com/tree-sitter/tree-sitter-bash/v0.25.1/queries/highlights.scm"],
			},
		},
	])

const FOCUS_REPORTING_ENABLE = "\x1b[?1004h"
const FOCUS_REPORTING_DISABLE = "\x1b[?1004l"
const COLOR_SCHEME_UPDATES_ENABLE = "\x1b[?2031h"
const COLOR_SCHEME_UPDATES_DISABLE = "\x1b[?2031l"
const FULL_SCREEN_REPAINT = "\x1b[2J\x1b[3J\x1b[H"

type AppBundle = {
	readonly RegistryProvider: (typeof import("@effect/atom-react"))["RegistryProvider"]
	readonly App: (typeof import("./app/App.js"))["App"]
}

let systemThemeGenerationCounter = 0
let notifySystemThemeReload = () => {}

const SYSTEM_THEME_READ_TIMEOUT_MS = 500
const SYSTEM_THEME_DEBUG_LOG_PATH = process.env.GHUI_DEBUG_THEME_RELOAD_LOG ?? null

const logReloadEvent = (event: SystemThemeReloadEvent) => {
	if (SYSTEM_THEME_DEBUG_LOG_PATH === null) return
	const line = `${new Date().toISOString()} ${JSON.stringify(event)}\n`
	void appendFile(SYSTEM_THEME_DEBUG_LOG_PATH, line).catch(() => {})
}

const StartupLogo = ({ hint }: { readonly hint: string }) => {
	const startupRenderer = useRenderer()
	const { width, height } = useTerminalDimensions()
	const [frame, setFrame] = useState(0)

	useEffect(() => {
		startupRenderer.setBackgroundColor(colors.background)
	}, [startupRenderer])

	useEffect(() => {
		const interval = globalThis.setInterval(() => setFrame((current) => current + 1), SPINNER_INTERVAL_MS)
		return () => globalThis.clearInterval(interval)
	}, [])

	return (
		<box width={width} height={height} flexDirection="column" backgroundColor={colors.background}>
			<LoadingLogoPane content={{ hint }} width={width} height={height} frame={frame} />
		</box>
	)
}

addGhUiParsers()

let resolvedAppBundle: AppBundle | null = null
let resolvedAppBundleError: unknown = null
const appBundlePromise: Promise<AppBundle> = Promise.all([import("@effect/atom-react"), import("./app/App.js")]).then(
	([{ RegistryProvider }, { App }]) => {
		const bundle = { RegistryProvider, App }
		resolvedAppBundle = bundle
		return bundle
	},
	(error) => {
		resolvedAppBundleError = error
		throw error
	},
)
void appBundlePromise.catch(() => {})

const renderer = await createCliRenderer({
	exitOnCtrlC: false,
	screenMode: "alternate-screen",
	externalOutputMode: "passthrough",
	onDestroy: () => {
		systemThemeReloader.dispose()
		process.stdout.write(COLOR_SCHEME_UPDATES_DISABLE + FOCUS_REPORTING_DISABLE)
		process.exit(0)
	},
})

// Let editor-launch (and any future hand-off) suspend the renderer so an
// interactive subprocess (nvim, etc.) can own the terminal, then reacquire it.
setTuiSuspender({
	suspend: () => {
		process.stdout.write(COLOR_SCHEME_UPDATES_DISABLE + FOCUS_REPORTING_DISABLE)
		renderer.suspend()
	},
	resume: () => {
		renderer.resume()
		process.stdout.write(FOCUS_REPORTING_ENABLE + COLOR_SCHEME_UPDATES_ENABLE)
		process.stdout.write(FULL_SCREEN_REPAINT)
		renderer.requestRender()
	},
})

const systemThemeReloader = createSystemThemeReloader({
	readPalette: (timeoutMs) => {
		renderer.clearPaletteCache()
		return renderer.getPalette({ timeout: timeoutMs, size: 16 })
	},
	applyColors: (terminalColors) => {
		setSystemThemeColors(terminalColors)
		renderer.setBackgroundColor(colors.background)
	},
	notify: () => {
		systemThemeGenerationCounter += 1
		notifySystemThemeReload()
	},
	isAutoReloadEnabled: () => Effect.runPromise(loadStoredSystemThemeAutoReload),
	setTimer: (fn, ms) => globalThis.setTimeout(fn, ms),
	clearTimer: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof globalThis.setTimeout>),
	delay: (ms) => new Promise<void>((resolve) => globalThis.setTimeout(resolve, ms)),
	config: { readTimeoutMs: SYSTEM_THEME_READ_TIMEOUT_MS },
	onEvent: logReloadEvent,
})

void appBundlePromise
	.then(() => {
		if (getActiveThemeId() === "system") {
			void systemThemeReloader.loadInitial().catch(() => {})
		}
	})
	.catch(() => {})

let terminalBlurred = false

renderer.on("blur", () => {
	terminalBlurred = true
})

renderer.on("focus", () => {
	if (!terminalBlurred) return
	terminalBlurred = false
	if (getActiveThemeId() === "system") {
		systemThemeReloader.requestRefresh({ maxAttempts: 1 })
	}
})

renderer.on("palette", (terminalColors) => {
	if (getActiveThemeId() === "system") {
		systemThemeReloader.applyExternalPalette(terminalColors)
	}
})

process.on("SIGUSR2", () => {
	systemThemeReloader.requestReload()
})

const Bootstrap = () => {
	const [appBundle, setAppBundle] = useState<AppBundle | null>(resolvedAppBundle)
	const [bootHint, setBootHint] = useState(() => (resolvedAppBundleError ? errorMessage(resolvedAppBundleError) : "Loading ghui app"))
	const [systemThemeGeneration, setSystemThemeGeneration] = useState(() => systemThemeGenerationCounter)

	useEffect(() => {
		let cancelled = false
		notifySystemThemeReload = () => setSystemThemeGeneration(systemThemeGenerationCounter)
		setSystemThemeGeneration(systemThemeGenerationCounter)
		void appBundlePromise.then(
			(bundle) => {
				if (cancelled) return
				setAppBundle(bundle)
			},
			(error) => {
				if (cancelled) return
				setBootHint(errorMessage(error))
			},
		)

		return () => {
			cancelled = true
			notifySystemThemeReload = () => {}
		}
	}, [])

	if (appBundle) {
		const { RegistryProvider, App } = appBundle
		return (
			<RegistryProvider>
				<App systemThemeGeneration={systemThemeGeneration} onRefreshSystemTheme={() => systemThemeReloader.requestRefresh({ maxAttempts: 1, debounceMs: 0 })} />
			</RegistryProvider>
		)
	}

	return <StartupLogo hint={bootHint} />
}

process.stdout.write(FOCUS_REPORTING_ENABLE + COLOR_SCHEME_UPDATES_ENABLE)
if (process.env.GHUI_FORCE_FULL_REPAINT_ON_START === "1") {
	process.stdout.write(FULL_SCREEN_REPAINT)
	renderer.requestRender()
}
globalThis.setTimeout(() => {
	if (process.platform !== "win32") process.kill(process.pid, "SIGWINCH")
	renderer.requestRender()
}, 0)

createRoot(renderer).render(<Bootstrap />)
