import { describe, expect, test } from "bun:test"
import {
	colors,
	ensureContrast,
	lineNumberTextColor,
	mixHex,
	filterThemeDefinitions,
	getActiveThemeId,
	isHexColor,
	isThemeId,
	pairedThemeId,
	setActiveTheme,
	setSystemThemeColors,
	themeDefinitions,
	themeToneForThemeId,
} from "../../src/preferences/colors.js"
import { submitReviewEventColor } from "../../src/features/pullRequests/comments/reviewOptions.js"

describe("themeDefinitions", () => {
	test("ships the curated 10 dark-mode themes", () => {
		expect(themeDefinitions.map((theme) => theme.id)).toEqual([
			"system",
			"tokyo-night",
			"catppuccin",
			"rose-pine",
			"gruvbox",
			"nord",
			"dracula",
			"kanagawa",
			"one-dark",
			"everforest",
		])
		expect(themeDefinitions.every((theme) => theme.tone === "dark")).toBe(true)
	})

	test("rejects removed theme ids", () => {
		expect(isThemeId("tokyo-night")).toBe(true)
		expect(isThemeId("ghui")).toBe(false)
		expect(isThemeId("catppuccin-latte")).toBe(false)
	})
})

describe("filterThemeDefinitions", () => {
	test("returns all dark themes and no light themes", () => {
		expect(filterThemeDefinitions("", "dark")).toHaveLength(10)
		expect(filterThemeDefinitions("", "light")).toEqual([])
	})

	test("filters by id, name, or description", () => {
		expect(filterThemeDefinitions("catppuccin", "dark").map((theme) => theme.id)).toEqual(["catppuccin"])
		expect(filterThemeDefinitions("tokyo", "dark").map((theme) => theme.id)).toEqual(["tokyo-night"])
		expect(filterThemeDefinitions("rose", "dark").map((theme) => theme.id)).toEqual(["rose-pine"])
	})
})

describe("themeToneForThemeId and pairedThemeId", () => {
	test("reports dark tone and null light pair for all curated themes", () => {
		for (const theme of themeDefinitions) {
			expect(themeToneForThemeId(theme.id)).toBe("dark")
			expect(pairedThemeId(theme.id, "light")).toBeNull()
		}
	})

	test("uses muted draft status and keeps selectedBg distinct from accent across themes", () => {
		for (const theme of themeDefinitions) {
			expect(theme.colors.status.draft).toBe(theme.colors.muted)
			expect(theme.colors.selectedBg).not.toBe(theme.colors.accent)
			expect(theme.colors.selectedBg).not.toBe(theme.colors.status.review)
		}
	})

	test("resolves theme-dependent review colors dynamically after theme changes", () => {
		const previous = getActiveThemeId()
		try {
			setActiveTheme("tokyo-night")
			expect(submitReviewEventColor("APPROVE")).toBe(colors.status.passing)
			setActiveTheme("gruvbox")
			expect(submitReviewEventColor("APPROVE")).toBe(colors.status.passing)
			expect(submitReviewEventColor("COMMENT")).toBe(colors.status.review)
			expect(submitReviewEventColor("REQUEST_CHANGES")).toBe(colors.status.failing)
		} finally {
			setActiveTheme(previous)
		}
	})
})

const relativeLuminance = (hex: string) => {
	const value = hex.replace(/^#/, "")
	const channels = [0, 2, 4].map((offset) => {
		const c = parseInt(value.slice(offset, offset + 2), 16) / 255
		return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
	})
	return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!
}

const contrastRatio = (left: string, right: string) => {
	const l1 = relativeLuminance(left)
	const l2 = relativeLuminance(right)
	return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
}

const withSystemPalette = (terminal: Parameters<typeof setSystemThemeColors>[0], assertion: () => void) => {
	const previousTheme = getActiveThemeId()
	try {
		setActiveTheme("system")
		setSystemThemeColors(terminal)
		assertion()
	} finally {
		setSystemThemeColors({
			palette: [],
			defaultForeground: null,
			defaultBackground: null,
			highlightBackground: null,
			highlightForeground: null,
		})
		setActiveTheme(previousTheme)
	}
}

describe("setSystemThemeColors", () => {
	test("maps accent, count, group headers, inline code, and status colors to distinct ANSI hues", () => {
		const bg = "#1f1714"
		withSystemPalette(
			{
				defaultBackground: bg,
				defaultForeground: "#dcd0bc",
				highlightBackground: null,
				highlightForeground: null,
				palette: [
					"#1f1714",
					"#b85c57",
					"#6d8c54",
					"#c79b54",
					"#6e7da2",
					"#9b769b",
					"#5e8d87",
					"#dcd0bc",
					"#584c47",
					"#d9736c",
					"#8ab06a",
					"#e0b56a",
					"#8b9cc2",
					"#b892b8",
					"#7eb0a8",
					"#f2e8d5",
				],
			},
			() => {
				expect(colors.accent).toBe("#8b9cc2")
				expect(colors.count).toBe("#e0b56a")
				expect(colors.repos.default).toBe("#7eb0a8")
				expect(colors.status.review).toBe("#7eb0a8")
				expect(colors.inlineCode).toBe("#b892b8")
				expect(colors.status.passing).toBe("#8ab06a")
				expect(colors.status.failing).toBe("#d9736c")
				expect(new Set([colors.accent, colors.count, colors.repos.default, colors.inlineCode, colors.status.passing, colors.status.failing]).size).toBe(6)
				expect(colors.status.draft).toBe(colors.muted)
				expect(isHexColor(colors.diff.contextBg)).toBe(true)
				// Muted text stays clearly secondary to primary foreground text while remaining readable.
				expect(contrastRatio(bg, colors.muted)).toBeGreaterThanOrEqual(3.5)
				expect(contrastRatio(bg, colors.muted)).toBeLessThan(contrastRatio(bg, colors.text) * 0.65)
			},
		)
	})

	test("uses readable brightBlack directly when it falls in the muted contrast range", () => {
		withSystemPalette(
			{
				defaultBackground: "#282828",
				defaultForeground: "#ebdbb2",
				highlightBackground: null,
				highlightForeground: null,
				palette: [
					"#282828",
					"#cc241d",
					"#98971a",
					"#d79921",
					"#458588",
					"#b16286",
					"#689d6a",
					"#a89984",
					"#928374",
					"#fb4934",
					"#b8bb26",
					"#fabd2f",
					"#83a598",
					"#d3869b",
					"#8ec07c",
					"#ebdbb2",
				],
			},
			() => {
				expect(colors.muted).toBe("#928374")
				expect(colors.status.passing).toBe("#b8bb26")
				expect(colors.status.failing).toBe("#fb4934")
				expect(colors.count).toBe("#fabd2f")
			},
		)
	})

	test("keeps colorful normal ANSI slots when bright slots are desaturated gray (Solarized Dark)", () => {
		const bg = "#002b36"
		withSystemPalette(
			{
				defaultBackground: bg,
				defaultForeground: "#839496",
				highlightBackground: null,
				highlightForeground: null,
				palette: [
					"#073642",
					"#dc322f",
					"#859900",
					"#b58900",
					"#268bd2",
					"#d33682",
					"#2aa198",
					"#eee8d5",
					"#002b36",
					"#cb4b16",
					"#586e75",
					"#657b83",
					"#839496",
					"#6c71c4",
					"#93a1a1",
					"#fdf6e3",
				],
			},
			() => {
				expect(colors.status.passing).toBe("#859900")
				expect(colors.count).toBe("#b58900")
				expect(colors.repos.default).toBe("#2aa198")
				expect(contrastRatio(bg, colors.status.failing)).toBeGreaterThanOrEqual(4.2)
				expect(contrastRatio(bg, colors.accent)).toBeGreaterThanOrEqual(4.2)
			},
		)
	})

	test("preserves Solarized Light ANSI hues and keeps diff text readable", () => {
		const bg = "#fdf6e3"
		withSystemPalette(
			{
				defaultBackground: bg,
				defaultForeground: "#657b83",
				highlightBackground: null,
				highlightForeground: null,
				palette: "073642 dc322f 859900 b58900 268bd2 d33682 2aa198 eee8d5 002b36 cb4b16 586e75 657b83 839496 6c71c4 93a1a1 fdf6e3".split(" ").map((hex) => "#" + hex),
			},
			() => {
				const [green, yellow, blue, cyan] = [colors.status.passing, colors.count, colors.accent, colors.link]
				expect(green).toMatch(/^#[0-9a-f]{4}00$/)
				expect(yellow).toMatch(/^#[0-9a-f]{4}00$/)
				expect(green).not.toBe(yellow)
				for (const color of [green, yellow, blue, cyan]) expect(contrastRatio(bg, color)).toBeGreaterThanOrEqual(4.2)
				for (const gutter of [colors.diff.lineNumberBg, colors.diff.addedLineNumberBg, colors.diff.removedLineNumberBg]) {
					expect(contrastRatio(gutter, lineNumberTextColor(gutter, colors.text))).toBeGreaterThanOrEqual(4.5)
				}
				const removedWordBg = mixHex(colors.diff.removedBg, colors.status.failing, 0.16)
				expect(contrastRatio(removedWordBg, ensureContrast(colors.muted, removedWordBg, 4.5))).toBeGreaterThanOrEqual(4.5)
			},
		)
	})

	test("preserves contrast hierarchy and readability on light terminal themes", () => {
		const bg = "#eff1f5"
		withSystemPalette(
			{
				defaultBackground: bg,
				defaultForeground: "#4c4f69",
				highlightBackground: null,
				highlightForeground: null,
				palette: [
					"#5c5f77",
					"#d20f39",
					"#40a02b",
					"#df8e1d",
					"#1e66f5",
					"#ea76cb",
					"#179299",
					"#acb0be",
					"#6c6f85",
					"#d20f39",
					"#40a02b",
					"#df8e1d",
					"#1e66f5",
					"#ea76cb",
					"#179299",
					"#bcc0cc",
				],
			},
			() => {
				expect(colors.selectedText).toBe("#000000")
				expect(contrastRatio(bg, colors.muted)).toBeGreaterThanOrEqual(3.5)
				expect(contrastRatio(bg, colors.muted)).toBeLessThan(contrastRatio(bg, colors.text) * 0.65)
				expect(contrastRatio(bg, colors.count)).toBeGreaterThanOrEqual(4.2)
				expect(contrastRatio(bg, colors.accent)).toBeGreaterThanOrEqual(4.2)
				expect(contrastRatio(bg, colors.repos.default)).toBeGreaterThanOrEqual(4.2)
			},
		)
	})
})
