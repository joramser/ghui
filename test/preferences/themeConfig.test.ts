import { describe, expect, test } from "bun:test"
import { normalizeThemeConfig, resolveThemeId, systemThemeConfigForTheme, themeConfigWithSelection } from "../../src/preferences/themeConfig.js"

describe("normalizeThemeConfig", () => {
	test("keeps existing fixed theme config as the default", () => {
		expect(normalizeThemeConfig({ theme: "catppuccin" })).toEqual({ mode: "fixed", theme: "catppuccin" })
	})

	test("falls back to tokyo-night for removed or unknown themes", () => {
		expect(normalizeThemeConfig({ theme: "ghui" })).toEqual({ mode: "fixed", theme: "tokyo-night" })
		expect(normalizeThemeConfig({ theme: "catppuccin-latte" })).toEqual({ mode: "fixed", theme: "tokyo-night" })
	})

	test("builds follow-system config with curated themes", () => {
		expect(normalizeThemeConfig({ themeMode: "system", darkTheme: "catppuccin", lightTheme: "rose-pine" })).toEqual({
			mode: "system",
			darkTheme: "catppuccin",
			lightTheme: "rose-pine",
		})
	})

	test("falls back to tokyo-night for removed system entries", () => {
		expect(normalizeThemeConfig({ themeMode: "system", theme: "nord", darkTheme: "missing", lightTheme: "catppuccin-latte" })).toEqual({
			mode: "system",
			darkTheme: "nord",
			lightTheme: "tokyo-night",
		})
	})
})

describe("resolveThemeId", () => {
	test("resolves fixed theme irrespective of appearance", () => {
		const config = { mode: "fixed", theme: "rose-pine" } as const
		expect(resolveThemeId(config, "dark")).toBe("rose-pine")
		expect(resolveThemeId(config, "light")).toBe("rose-pine")
	})

	test("resolves system theme by appearance", () => {
		const config = { mode: "system", darkTheme: "rose-pine", lightTheme: "nord" } as const
		expect(resolveThemeId(config, "dark")).toBe("rose-pine")
		expect(resolveThemeId(config, "light")).toBe("nord")
	})
})

describe("themeConfigWithSelection", () => {
	test("updates the selected system tone only", () => {
		expect(themeConfigWithSelection({ mode: "system", darkTheme: "tokyo-night", lightTheme: "catppuccin" }, "rose-pine", "light")).toEqual({
			mode: "system",
			darkTheme: "tokyo-night",
			lightTheme: "rose-pine",
		})
	})

	test("creates a system config from one fixed theme", () => {
		expect(systemThemeConfigForTheme("gruvbox")).toEqual({ mode: "system", darkTheme: "gruvbox", lightTheme: "tokyo-night" })
	})
})
