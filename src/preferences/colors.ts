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

const rgbToHex = ({ r, g, b }: { readonly r: number; readonly g: number; readonly b: number }) =>
	`#${[r, g, b]
		.map((component) =>
			Math.max(0, Math.min(255, Math.round(component)))
				.toString(16)
				.padStart(2, "0"),
		)
		.join("")}`

export const mixHex = (base: string, overlay: string, amount: number) => {
	const from = hexToRgb(base)
	const to = hexToRgb(overlay)
	return rgbToHex({
		r: from.r + (to.r - from.r) * amount,
		g: from.g + (to.g - from.g) * amount,
		b: from.b + (to.b - from.b) * amount,
	})
}

export const rowHoverBackground = () => mixHex(colors.modalBackground, colors.selectedBg, 0.38)

const grayscaleRamp = (background: string) => {
	const bg = hexToRgb(background)
	const bgLum = luminance(background)
	const isDark = bgLum < 128
	const grays: Record<number, string> = {}

	for (let i = 1; i <= 12; i++) {
		const factor = i / 12
		let r: number
		let g: number
		let b: number

		if (isDark) {
			if (bgLum < 10) {
				const value = Math.floor(factor * 0.4 * 255)
				r = value
				g = value
				b = value
			} else {
				const nextLum = bgLum + (255 - bgLum) * factor * 0.4
				const ratio = nextLum / bgLum
				r = Math.min(bg.r * ratio, 255)
				g = Math.min(bg.g * ratio, 255)
				b = Math.min(bg.b * ratio, 255)
			}
		} else if (bgLum > 245) {
			const value = Math.floor(255 - factor * 0.4 * 255)
			r = value
			g = value
			b = value
		} else {
			const nextLum = bgLum * (1 - factor * 0.4)
			const ratio = nextLum / bgLum
			r = Math.max(bg.r * ratio, 0)
			g = Math.max(bg.g * ratio, 0)
			b = Math.max(bg.b * ratio, 0)
		}

		grays[i] = rgbToHex({ r, g, b })
	}

	return grays
}

const mutedTextColor = (background: string) => {
	const bgLum = luminance(background)
	const isDark = bgLum < 128
	const value = isDark ? (bgLum < 10 ? 180 : Math.min(Math.floor(160 + bgLum * 0.3), 200)) : bgLum > 245 ? 75 : Math.max(Math.floor(100 - (255 - bgLum) * 0.2), 60)
	return rgbToHex({ r: value, g: value, b: value })
}

const contrastText = (background: string) => (luminance(background) > 128 ? "#000000" : "#ffffff")

export const lineNumberTextColor = (background: string, foreground: string) => {
	const bg = readableHex(background, foreground)
	const fg = readableHex(foreground, contrastText(bg))
	const contrast = Math.abs(luminance(bg) - luminance(fg))
	return mixHex(bg, fg, contrast < 90 ? 0.62 : 0.5)
}

const makeSystemColors = (terminal?: TerminalThemeColors): ColorPalette => {
	const palette = terminal?.palette ?? []
	const terminalBackground = readableHex(terminal?.defaultBackground, readableHex(palette[0], "#000000"))
	const text = readableHex(terminal?.defaultForeground, readableHex(palette[7], "#ffffff"))
	const grays = grayscaleRamp(terminalBackground)
	const isDark = luminance(terminalBackground) < 128
	const red = readableHex(palette[1], "#cc0000")
	const green = readableHex(palette[2], "#4e9a06")
	const yellow = readableHex(palette[3], "#c4a000")
	const blue = readableHex(palette[4], "#3465a4")
	const magenta = readableHex(palette[5], "#75507b")
	const brightBlack = readableHex(palette[8], mutedTextColor(terminalBackground))
	const brightGreen = readableHex(palette[10], green)
	const brightBlue = readableHex(palette[12], blue)
	const brightMagenta = readableHex(palette[13], magenta)
	const primary = brightBlue
	const selectedBg = mixHex(terminalBackground, primary, isDark ? 0.32 : 0.22)
	const panel = grays[2] ?? mixHex(terminalBackground, text, isDark ? 0.07 : 0.08)
	const element = grays[3] ?? mixHex(terminalBackground, text, isDark ? 0.1 : 0.1)
	const border = grays[7] ?? mixHex(terminalBackground, text, isDark ? 0.24 : 0.24)
	const borderSubtle = grays[6] ?? border
	const diffAlpha = isDark ? 0.22 : 0.14

	return {
		background: "transparent",
		modalBackground: panel,
		text,
		muted: mutedTextColor(terminalBackground),
		separator: border,
		accent: primary,
		link: brightBlue,
		inlineCode: brightGreen,
		error: red,
		selectedBg,
		selectedText: contrastText(selectedBg),
		count: primary,
		status: {
			draft: mutedTextColor(terminalBackground),
			approved: green,
			changes: red,
			review: primary,
			none: brightBlack,
			passing: green,
			pending: yellow,
			failing: red,
		},
		repos: {
			opencode: primary,
			"effect-smol": green,
			"opencode-console": brightMagenta,
			opencontrol: yellow,
			default: blue,
		},
		diff: {
			addedBg: mixHex(terminalBackground, green, diffAlpha),
			removedBg: mixHex(terminalBackground, red, diffAlpha),
			contextBg: panel,
			lineNumberBg: borderSubtle,
			addedLineNumberBg: mixHex(element, green, diffAlpha),
			removedLineNumberBg: mixHex(element, red, diffAlpha),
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
