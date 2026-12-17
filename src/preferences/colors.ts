export type ThemeId = "system" | "tokyo-night" | "catppuccin" | "rose-pine" | "gruvbox" | "nord" | "dracula" | "kanagawa" | "one-dark" | "everforest"

export type ThemeTone = "dark" | "light"

export interface ColorPalette {
	readonly background: string
	readonly modalBackground: string
	readonly text: string
	readonly muted: string
	readonly separator: string
	readonly accent: string
	readonly link: string
	readonly inlineCode: string
	readonly error: string
	readonly selectedBg: string
	readonly selectedText: string
	readonly count: string
	readonly status: {
		readonly draft: string
		readonly approved: string
		readonly changes: string
		readonly review: string
		readonly none: string
		readonly passing: string
		readonly pending: string
		readonly failing: string
	}
	readonly repos: {
		readonly opencode: string
		readonly "effect-smol": string
		readonly "opencode-console": string
		readonly opencontrol: string
		readonly default: string
	}
	readonly diff: {
		readonly addedBg: string
		readonly removedBg: string
		readonly contextBg: string
		readonly lineNumberBg: string
		readonly addedLineNumberBg: string
		readonly removedLineNumberBg: string
	}
}

export interface ThemeDefinition {
	readonly id: ThemeId
	readonly name: string
	readonly description: string
	readonly tone: ThemeTone
	readonly colors: ColorPalette
}

interface TerminalThemeColors {
	readonly palette: readonly (string | null)[]
	readonly defaultForeground: string | null
	readonly defaultBackground: string | null
	readonly highlightBackground: string | null
	readonly highlightForeground: string | null
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?$/

export const isHexColor = (value: string | null | undefined): value is string => typeof value === "string" && HEX_COLOR_RE.test(value)

const readableHex = (value: string | null | undefined, fallback: string) => (isHexColor(value) ? value : fallback)

const hexToRgb = (hex: string) => {
	const value = hex.replace(/^#/, "").slice(0, 6)
	return {
		r: parseInt(value.slice(0, 2), 16),
		g: parseInt(value.slice(2, 4), 16),
		b: parseInt(value.slice(4, 6), 16),
	}
}

const luminance = (hex: string) => {
	const { r, g, b } = hexToRgb(hex)
	return 0.299 * r + 0.587 * g + 0.114 * b
}

const srgbChannel = (channel: number) => {
	const normalized = channel / 255
	return normalized <= 0.03928 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4
}

export const relativeLuminance = (hex: string) => {
	const { r, g, b } = hexToRgb(hex)
	return 0.2126 * srgbChannel(r) + 0.7152 * srgbChannel(g) + 0.0722 * srgbChannel(b)
}

export const contrastRatio = (left: string, right: string) => {
	const l1 = relativeLuminance(left)
	const l2 = relativeLuminance(right)
	return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
}

const chroma = (hex: string) => {
	const { r, g, b } = hexToRgb(hex)
	return Math.max(r, g, b) - Math.min(r, g, b)
}

const rgbToHex = ({ r, g, b }: { readonly r: number; readonly g: number; readonly b: number }) =>
	`#${[r, g, b]
		.map((component) =>
			Math.max(0, Math.min(255, Math.round(component)))
				.toString(16)
				.padStart(2, "0"),
		)
		.join("")}`

export const surfaceBackground = (palette: Pick<ColorPalette, "background" | "modalBackground" | "diff"> = colors) =>
	isHexColor(palette.background)
		? palette.background
		: isHexColor(palette.diff.contextBg)
			? palette.diff.contextBg
			: isHexColor(palette.modalBackground)
				? palette.modalBackground
				: "#1a1b26"

export const mixHex = (base: string, overlay: string, amount: number) => {
	const safeBase = isHexColor(base) ? base : surfaceBackground()
	if (!isHexColor(overlay)) return safeBase
	const from = hexToRgb(safeBase)
	const to = hexToRgb(overlay)
	return rgbToHex({
		r: from.r + (to.r - from.r) * amount,
		g: from.g + (to.g - from.g) * amount,
		b: from.b + (to.b - from.b) * amount,
	})
}

const contrastCache = new Map<string, string>()
const MAX_CONTRAST_CACHE_SIZE = 1024

export const ensureContrast = (foreground: string, background: string, minimum: number) => {
	const key = `${foreground}\0${background}\0${minimum}`
	const cached = contrastCache.get(key)
	if (cached !== undefined) return cached
	const bgLum = relativeLuminance(background)
	const meetsContrast = (color: string) => {
		const fgLum = relativeLuminance(color)
		return (Math.max(bgLum, fgLum) + 0.05) / (Math.min(bgLum, fgLum) + 0.05) >= minimum
	}
	let result = foreground
	if (!meetsContrast(foreground)) {
		const target = bgLum > 0.179 ? "#000000" : "#ffffff"
		result = target
		for (const amount of [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]) {
			const candidate = mixHex(foreground, target, amount)
			if (meetsContrast(candidate)) {
				result = candidate
				break
			}
		}
	}
	if (contrastCache.size >= MAX_CONTRAST_CACHE_SIZE) contrastCache.clear()
	contrastCache.set(key, result)
	return result
}

export const rowHoverBackground = () => mixHex(colors.modalBackground, colors.selectedBg, 0.38)

const pickReadableAnsi = (background: string, normalCandidate: string | null | undefined, brightCandidate: string | null | undefined, fallback: string, minContrast = 4.2) => {
	const normal = readableHex(normalCandidate, fallback)
	const bright = readableHex(brightCandidate, normal)
	const normalContrast = contrastRatio(background, normal)
	const brightContrast = contrastRatio(background, bright)
	// Prefer the higher-contrast ANSI slot unless the bright slot is a desaturated
	// neutral (e.g., Solarized Dark maps bright ANSI slots to gray base tones).
	const normalChroma = chroma(normal)
	const brightPreservesHue = normalChroma < 24 || chroma(bright) >= Math.max(24, normalChroma * 0.45)
	const preferBright = brightPreservesHue && brightContrast > normalContrast + (normalContrast < 3 ? 0 : 0.35)
	const chosen = preferBright ? bright : normal
	if (contrastRatio(background, chosen) >= minContrast) return chosen
	const liftTarget = contrastText(background)
	for (const amount of [0.15, 0.3, 0.45]) {
		const lifted = mixHex(chosen, liftTarget, amount)
		if (contrastRatio(background, lifted) >= minContrast) return lifted
	}
	return mixHex(chosen, liftTarget, 0.45)
}

const deriveMutedTextColor = (background: string, foreground: string, brightBlackCandidate: string | null | undefined) => {
	const textContrast = contrastRatio(background, foreground)
	const bgLum = luminance(background)
	const fgLum = luminance(foreground)
	const lumSpan = fgLum - bgLum

	if (isHexColor(brightBlackCandidate)) {
		const bbContrast = contrastRatio(background, brightBlackCandidate)
		const bbPos = Math.abs(lumSpan) > 1 ? (luminance(brightBlackCandidate) - bgLum) / lumSpan : 0.5
		if (bbContrast >= 3.3 && bbPos >= 0.38 && bbPos <= 0.64 && bbContrast <= textContrast * 0.68) {
			return brightBlackCandidate
		}
	}

	const isDark = bgLum < 128
	const minContrast = Math.min(3.8, textContrast * 0.55)
	const maxContrast = Math.max(minContrast, Math.min(4.8, textContrast * 0.62))
	let amount = isDark ? 0.52 : 0.62
	let candidate = mixHex(background, foreground, amount)

	for (let step = 0; step < 8; step++) {
		const cr = contrastRatio(background, candidate)
		if (cr < minContrast && amount < 0.72) {
			amount = Math.min(0.72, amount + 0.04)
			candidate = mixHex(background, foreground, amount)
		} else if (cr > maxContrast && amount > 0.38) {
			amount = Math.max(0.38, amount - 0.04)
			candidate = mixHex(background, foreground, amount)
		} else {
			break
		}
	}

	return candidate
}

const contrastText = (background: string) => (luminance(background) > 128 ? "#000000" : "#ffffff")

export const lineNumberTextColor = (background: string, foreground: string) => {
	const bg = readableHex(background, foreground)
	const fg = readableHex(foreground, contrastText(bg))
	const contrast = Math.abs(luminance(bg) - luminance(fg))
	return ensureContrast(mixHex(bg, fg, contrast < 90 ? 0.62 : 0.5), bg, 4.5)
}

const makeSystemColors = (terminal?: TerminalThemeColors): ColorPalette => {
	const palette = terminal?.palette ?? []
	const terminalBackground = readableHex(terminal?.defaultBackground, readableHex(palette[0], "#000000"))
	const text = readableHex(terminal?.defaultForeground, readableHex(palette[7], "#ffffff"))
	const isDark = luminance(terminalBackground) < 128
	const muted = deriveMutedTextColor(terminalBackground, text, palette[8])
	const red = pickReadableAnsi(terminalBackground, palette[1], palette[9], "#f7768e")
	const green = pickReadableAnsi(terminalBackground, palette[2], palette[10], "#9ece6a")
	const yellow = pickReadableAnsi(terminalBackground, palette[3], palette[11], "#e0af68")
	const blue = pickReadableAnsi(terminalBackground, palette[4], palette[12], "#7aa2f7")
	const magenta = pickReadableAnsi(terminalBackground, palette[5], palette[13], "#bb9af7")
	const cyan = pickReadableAnsi(terminalBackground, palette[6], palette[14], "#7dcfff")
	const accent = blue
	const selectionTint = mixHex(text, accent, 0.45)
	const selectedBg = mixHex(terminalBackground, selectionTint, isDark ? 0.2 : 0.16)
	const panel = mixHex(terminalBackground, text, isDark ? 0.08 : 0.06)
	const border = mixHex(terminalBackground, text, isDark ? 0.26 : 0.24)
	const lineNumberBg = isDark ? mixHex(terminalBackground, "#000000", 0.22) : mixHex(terminalBackground, text, 0.05)
	const diffAlpha = isDark ? 0.15 : 0.12

	return {
		background: "transparent",
		modalBackground: panel,
		text,
		muted,
		separator: border,
		accent,
		link: cyan,
		inlineCode: magenta,
		error: red,
		selectedBg,
		selectedText: contrastText(selectedBg),
		count: yellow,
		status: {
			draft: muted,
			approved: green,
			changes: red,
			review: cyan,
			none: muted,
			passing: green,
			pending: yellow,
			failing: red,
		},
		repos: {
			opencode: accent,
			"effect-smol": green,
			"opencode-console": magenta,
			opencontrol: yellow,
			default: cyan,
		},
		diff: {
			addedBg: mixHex(terminalBackground, green, diffAlpha),
			removedBg: mixHex(terminalBackground, red, diffAlpha),
			contextBg: terminalBackground,
			lineNumberBg,
			addedLineNumberBg: mixHex(lineNumberBg, green, diffAlpha),
			removedLineNumberBg: mixHex(lineNumberBg, red, diffAlpha),
		},
	}
}

const systemColors: ColorPalette = makeSystemColors()

const tokyoNightColors: ColorPalette = {
	background: "#1a1b26",
	modalBackground: "#24283b",
	text: "#c0caf5",
	muted: "#787c99",
	separator: "#3b4261",
	accent: "#7aa2f7",
	link: "#7dcfff",
	inlineCode: "#bb9af7",
	error: "#f7768e",
	selectedBg: "#283457",
	selectedText: "#ffffff",
	count: "#ff9e64",
	status: {
		draft: "#787c99",
		approved: "#9ece6a",
		changes: "#f7768e",
		review: "#7dcfff",
		none: "#787c99",
		passing: "#9ece6a",
		pending: "#e0af68",
		failing: "#f7768e",
	},
	repos: {
		opencode: "#7aa2f7",
		"effect-smol": "#9ece6a",
		"opencode-console": "#bb9af7",
		opencontrol: "#ff9e64",
		default: "#7dcfff",
	},
	diff: {
		addedBg: "#203326",
		removedBg: "#3a222c",
		contextBg: "transparent",
		lineNumberBg: "#16161e",
		addedLineNumberBg: "#1b2f23",
		removedLineNumberBg: "#33202a",
	},
}

const catppuccinColors: ColorPalette = {
	background: "#1e1e2e",
	modalBackground: "#313244",
	text: "#cdd6f4",
	muted: "#7f849c",
	separator: "#45475a",
	accent: "#cba6f7",
	link: "#89b4fa",
	inlineCode: "#f5c2e7",
	error: "#f38ba8",
	selectedBg: "#45475a",
	selectedText: "#f5e0dc",
	count: "#fab387",
	status: {
		draft: "#7f849c",
		approved: "#a6e3a1",
		changes: "#f38ba8",
		review: "#89b4fa",
		none: "#7f849c",
		passing: "#a6e3a1",
		pending: "#f9e2af",
		failing: "#f38ba8",
	},
	repos: {
		opencode: "#89b4fa",
		"effect-smol": "#a6e3a1",
		"opencode-console": "#f5c2e7",
		opencontrol: "#fab387",
		default: "#74c7ec",
	},
	diff: {
		addedBg: "#243927",
		removedBg: "#3b2532",
		contextBg: "transparent",
		lineNumberBg: "#181825",
		addedLineNumberBg: "#203524",
		removedLineNumberBg: "#36232f",
	},
}

const rosePineColors: ColorPalette = {
	background: "#191724",
	modalBackground: "#26233a",
	text: "#e0def4",
	muted: "#908caa",
	separator: "#524f67",
	accent: "#c4a7e7",
	link: "#9ccfd8",
	inlineCode: "#f6c177",
	error: "#eb6f92",
	selectedBg: "#403d52",
	selectedText: "#f6f1ff",
	count: "#ebbcba",
	status: {
		draft: "#908caa",
		approved: "#9ccfd8",
		changes: "#eb6f92",
		review: "#31748f",
		none: "#908caa",
		passing: "#9ccfd8",
		pending: "#f6c177",
		failing: "#eb6f92",
	},
	repos: {
		opencode: "#31748f",
		"effect-smol": "#9ccfd8",
		"opencode-console": "#c4a7e7",
		opencontrol: "#f6c177",
		default: "#ebbcba",
	},
	diff: {
		addedBg: "#23343a",
		removedBg: "#3a2534",
		contextBg: "transparent",
		lineNumberBg: "#1f1d2e",
		addedLineNumberBg: "#203137",
		removedLineNumberBg: "#352330",
	},
}

const gruvboxColors: ColorPalette = {
	background: "#282828",
	modalBackground: "#3c3836",
	text: "#ebdbb2",
	muted: "#928374",
	separator: "#665c54",
	accent: "#fabd2f",
	link: "#83a598",
	inlineCode: "#d3869b",
	error: "#fb4934",
	selectedBg: "#504945",
	selectedText: "#fbf1c7",
	count: "#fe8019",
	status: {
		draft: "#928374",
		approved: "#b8bb26",
		changes: "#fb4934",
		review: "#83a598",
		none: "#928374",
		passing: "#b8bb26",
		pending: "#fabd2f",
		failing: "#fb4934",
	},
	repos: {
		opencode: "#83a598",
		"effect-smol": "#b8bb26",
		"opencode-console": "#d3869b",
		opencontrol: "#fe8019",
		default: "#8ec07c",
	},
	diff: {
		addedBg: "#32361f",
		removedBg: "#3c2927",
		contextBg: "transparent",
		lineNumberBg: "#1d2021",
		addedLineNumberBg: "#2f331e",
		removedLineNumberBg: "#382726",
	},
}

const nordColors: ColorPalette = {
	background: "#2e3440",
	modalBackground: "#3b4252",
	text: "#eceff4",
	muted: "#8892a7",
	separator: "#4c566a",
	accent: "#88c0d0",
	link: "#81a1c1",
	inlineCode: "#b48ead",
	error: "#bf616a",
	selectedBg: "#434c5e",
	selectedText: "#eceff4",
	count: "#ebcb8b",
	status: {
		draft: "#8892a7",
		approved: "#a3be8c",
		changes: "#bf616a",
		review: "#81a1c1",
		none: "#8892a7",
		passing: "#a3be8c",
		pending: "#ebcb8b",
		failing: "#bf616a",
	},
	repos: {
		opencode: "#81a1c1",
		"effect-smol": "#a3be8c",
		"opencode-console": "#b48ead",
		opencontrol: "#d08770",
		default: "#88c0d0",
	},
	diff: {
		addedBg: "#334033",
		removedBg: "#433238",
		contextBg: "transparent",
		lineNumberBg: "#242933",
		addedLineNumberBg: "#303d31",
		removedLineNumberBg: "#3f3036",
	},
}

const draculaColors: ColorPalette = {
	background: "#282a36",
	modalBackground: "#343746",
	text: "#f8f8f2",
	muted: "#8f94b8",
	separator: "#4f5268",
	accent: "#bd93f9",
	link: "#8be9fd",
	inlineCode: "#ff79c6",
	error: "#ff5555",
	selectedBg: "#44475a",
	selectedText: "#f8f8f2",
	count: "#ffb86c",
	status: {
		draft: "#8f94b8",
		approved: "#50fa7b",
		changes: "#ff5555",
		review: "#8be9fd",
		none: "#8f94b8",
		passing: "#50fa7b",
		pending: "#f1fa8c",
		failing: "#ff5555",
	},
	repos: {
		opencode: "#8be9fd",
		"effect-smol": "#50fa7b",
		"opencode-console": "#ff79c6",
		opencontrol: "#ffb86c",
		default: "#bd93f9",
	},
	diff: {
		addedBg: "#203a29",
		removedBg: "#43272f",
		contextBg: "transparent",
		lineNumberBg: "#21222c",
		addedLineNumberBg: "#1d3627",
		removedLineNumberBg: "#3d252c",
	},
}

const kanagawaColors: ColorPalette = {
	background: "#1f1f28",
	modalBackground: "#2a2a37",
	text: "#dcd7ba",
	muted: "#727169",
	separator: "#54546d",
	accent: "#7e9cd8",
	link: "#7fb4ca",
	inlineCode: "#d27e99",
	error: "#c34043",
	selectedBg: "#363646",
	selectedText: "#fff7d6",
	count: "#ffa066",
	status: {
		draft: "#727169",
		approved: "#76946a",
		changes: "#c34043",
		review: "#7e9cd8",
		none: "#727169",
		passing: "#76946a",
		pending: "#c0a36e",
		failing: "#c34043",
	},
	repos: {
		opencode: "#7e9cd8",
		"effect-smol": "#98bb6c",
		"opencode-console": "#957fb8",
		opencontrol: "#ffa066",
		default: "#7fb4ca",
	},
	diff: {
		addedBg: "#253326",
		removedBg: "#3a2528",
		contextBg: "transparent",
		lineNumberBg: "#16161d",
		addedLineNumberBg: "#223025",
		removedLineNumberBg: "#352326",
	},
}

const oneDarkColors: ColorPalette = {
	background: "#282c34",
	modalBackground: "#2c313c",
	text: "#abb2bf",
	muted: "#7f848e",
	separator: "#4b5263",
	accent: "#61afef",
	link: "#56b6c2",
	inlineCode: "#c678dd",
	error: "#e06c75",
	selectedBg: "#3e4451",
	selectedText: "#ffffff",
	count: "#d19a66",
	status: {
		draft: "#7f848e",
		approved: "#98c379",
		changes: "#e06c75",
		review: "#61afef",
		none: "#7f848e",
		passing: "#98c379",
		pending: "#e5c07b",
		failing: "#e06c75",
	},
	repos: {
		opencode: "#61afef",
		"effect-smol": "#98c379",
		"opencode-console": "#c678dd",
		opencontrol: "#d19a66",
		default: "#56b6c2",
	},
	diff: {
		addedBg: "#27362b",
		removedBg: "#3a282c",
		contextBg: "transparent",
		lineNumberBg: "#21252b",
		addedLineNumberBg: "#243228",
		removedLineNumberBg: "#35262a",
	},
}

const everforestColors: ColorPalette = {
	background: "#2d353b",
	modalBackground: "#343f44",
	text: "#d3c6aa",
	muted: "#859289",
	separator: "#56635f",
	accent: "#7fbbb3",
	link: "#7fbbb3",
	inlineCode: "#d699b6",
	error: "#e67e80",
	selectedBg: "#465258",
	selectedText: "#fff4d6",
	count: "#e69875",
	status: {
		draft: "#859289",
		approved: "#a7c080",
		changes: "#e67e80",
		review: "#7fbbb3",
		none: "#859289",
		passing: "#a7c080",
		pending: "#dbbc7f",
		failing: "#e67e80",
	},
	repos: {
		opencode: "#7fbbb3",
		"effect-smol": "#a7c080",
		"opencode-console": "#d699b6",
		opencontrol: "#e69875",
		default: "#83c092",
	},
	diff: {
		addedBg: "#33422f",
		removedBg: "#463333",
		contextBg: "transparent",
		lineNumberBg: "#232a2e",
		addedLineNumberBg: "#303d2d",
		removedLineNumberBg: "#403030",
	},
}

// Ayu theme - Modern bright theme with dark, mirage, and light variants
// GitHub Dark Dimmed - Slightly muted variant of GitHub Dark Default
// Material Palenight - Purple-tinted material theme variant
// Cursor theme - Deep charcoal base with Anysphere's signature bright blue accents
export const themeDefinitions: readonly ThemeDefinition[] = [
	{ id: "system", name: "System", description: "Use the terminal foreground, background, and ANSI palette", tone: "dark", colors: systemColors },
	{ id: "tokyo-night", name: "Tokyo Night", description: "Cool indigo surfaces with neon editor accents", tone: "dark", colors: tokyoNightColors },
	{ id: "catppuccin", name: "Catppuccin", description: "Mocha lavender, peach, and soft pastel contrast", tone: "dark", colors: catppuccinColors },
	{ id: "rose-pine", name: "Rose Pine", description: "Muted rose, pine, and gold on dusky violet", tone: "dark", colors: rosePineColors },
	{ id: "gruvbox", name: "Gruvbox", description: "Retro warm earth tones with punchy semantic accents", tone: "dark", colors: gruvboxColors },
	{ id: "nord", name: "Nord", description: "Arctic blue-gray surfaces with frosty accents", tone: "dark", colors: nordColors },
	{ id: "dracula", name: "Dracula", description: "High-contrast purple, pink, cyan, and green", tone: "dark", colors: draculaColors },
	{ id: "kanagawa", name: "Kanagawa", description: "Ink-wash indigo, wave blues, and autumn accents", tone: "dark", colors: kanagawaColors },
	{ id: "one-dark", name: "One Dark", description: "Atom-style charcoal with clean blue and green accents", tone: "dark", colors: oneDarkColors },
	{ id: "everforest", name: "Everforest", description: "Soft green-gray forest tones with warm highlights", tone: "dark", colors: everforestColors },
] as const

const pairedThemeIds: Partial<Record<ThemeId, ThemeId>> = {}

let activeTheme = themeDefinitions.find((theme) => theme.id === "tokyo-night") ?? themeDefinitions[0]!

export const colors: ColorPalette = { ...tokyoNightColors }

export const getActiveThemeId = (): ThemeId => activeTheme.id

export const getThemeDefinition = (id: ThemeId) => themeDefinitions.find((theme) => theme.id === id) ?? themeDefinitions[0]!

export const isThemeId = (value: unknown): value is ThemeId => typeof value === "string" && themeDefinitions.some((theme) => theme.id === value)

export const themeToneForThemeId = (id: ThemeId): ThemeTone => getThemeDefinition(id).tone

export const oppositeThemeTone = (tone: ThemeTone): ThemeTone => (tone === "dark" ? "light" : "dark")

export const pairedThemeId = (id: ThemeId, tone: ThemeTone): ThemeId | null => {
	const pairedId = pairedThemeIds[id]
	return pairedId && themeToneForThemeId(pairedId) === tone ? pairedId : null
}

export const filterThemeDefinitions = (query: string, tone: ThemeTone = "dark") => {
	const normalized = query.trim().toLowerCase()
	const matchingTone = themeDefinitions.filter((theme) => theme.tone === tone)
	if (normalized.length === 0) return matchingTone
	return matchingTone.filter((theme) => theme.id.includes(normalized) || theme.name.toLowerCase().includes(normalized) || theme.description.toLowerCase().includes(normalized))
}

export const setActiveTheme = (id: ThemeId) => {
	if (activeTheme.id === id) return
	activeTheme = getThemeDefinition(id)
	Object.assign(colors, activeTheme.colors)
}

export const setSystemThemeColors = (terminalColors: TerminalThemeColors) => {
	Object.assign(systemColors, makeSystemColors(terminalColors))
	if (activeTheme.id === "system") {
		Object.assign(colors, systemColors)
	}
}
