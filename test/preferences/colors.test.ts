import { describe, expect, test } from "bun:test"
import { filterThemeDefinitions, isThemeId, pairedThemeId, themeDefinitions, themeToneForThemeId } from "../../src/preferences/colors.js"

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
})
