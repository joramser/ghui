import type { HighlighterCore, ThemeRegistration, ThemeRegistrationRaw } from "@shikijs/core"
import type { ColorPalette, ThemeId } from "../../../preferences/colors.js"
import type { DiffFilePatch } from "./diff.js"
import { parseDiffHunks, type DiffSlice } from "./diffModel.js"
import type { TextRange } from "./wordDiff.js"

const grammarLoaders = new Map([
	["typescript", () => import("@shikijs/langs/typescript")],
	["tsx", () => import("@shikijs/langs/tsx")],
	["javascript", () => import("@shikijs/langs/javascript")],
	["jsx", () => import("@shikijs/langs/jsx")],
	["json", () => import("@shikijs/langs/json")],
	["jsonc", () => import("@shikijs/langs/jsonc")],
	["yaml", () => import("@shikijs/langs/yaml")],
	["toml", () => import("@shikijs/langs/toml")],
	["markdown", () => import("@shikijs/langs/markdown")],
	["bash", () => import("@shikijs/langs/bash")],
	["css", () => import("@shikijs/langs/css")],
	["html", () => import("@shikijs/langs/html")],
	["sql", () => import("@shikijs/langs/sql")],
	["python", () => import("@shikijs/langs/python")],
	["rust", () => import("@shikijs/langs/rust")],
	["go", () => import("@shikijs/langs/go")],
	["c", () => import("@shikijs/langs/c")],
	["cpp", () => import("@shikijs/langs/cpp")],
	["java", () => import("@shikijs/langs/java")],
	["ruby", () => import("@shikijs/langs/ruby")],
	["zig", () => import("@shikijs/langs/zig")],
	["dockerfile", () => import("@shikijs/langs/dockerfile")],
	["diff", () => import("@shikijs/langs/diff")],
	["graphql", () => import("@shikijs/langs/graphql")],
	["nix", () => import("@shikijs/langs/nix")],
	["swift", () => import("@shikijs/langs/swift")],
	["kotlin", () => import("@shikijs/langs/kotlin")],
	["lua", () => import("@shikijs/langs/lua")],
	["hcl", () => import("@shikijs/langs/hcl")],
	["xml", () => import("@shikijs/langs/xml")],
	["ini", () => import("@shikijs/langs/ini")],
	["make", () => import("@shikijs/langs/make")],
])

const themeLoaders = {
	"tokyo-night": () => import("@shikijs/themes/tokyo-night"),
	catppuccin: () => import("@shikijs/themes/catppuccin-mocha"),
	"rose-pine": () => import("@shikijs/themes/rose-pine"),
	gruvbox: () => import("@shikijs/themes/gruvbox-dark-medium"),
	nord: () => import("@shikijs/themes/nord"),
	dracula: () => import("@shikijs/themes/dracula"),
	kanagawa: () => import("@shikijs/themes/kanagawa-wave"),
	"one-dark": () => import("@shikijs/themes/one-dark-pro"),
	everforest: () => import("@shikijs/themes/everforest-dark"),
} satisfies Record<Exclude<ThemeId, "system">, () => Promise<{ default: ThemeRegistration }>>

const syntaxRules = [
	{ scope: "", color: "#010101", foreground: (p: ColorPalette) => p.text },
	{ scope: "punctuation", color: "#0a0a0a", foreground: (p: ColorPalette) => p.text },
	{ scope: "keyword, storage.type, storage.modifier", color: "#020202", foreground: (p: ColorPalette) => p.accent, fontStyle: "bold" },
	{ scope: "string, punctuation.definition.string", color: "#030303", foreground: (p: ColorPalette) => p.inlineCode },
	{ scope: "comment, punctuation.definition.comment", color: "#040404", foreground: (p: ColorPalette) => p.muted, fontStyle: "italic" },
	{
		scope: "constant.numeric, constant.language, constant.character, support.constant, variable.other.constant",
		color: "#050505",
		foreground: (p: ColorPalette) => p.status.review,
	},
	{
		scope: "entity.name.function, support.function, meta.function-call.generic, variable.function",
		color: "#060606",
		foreground: (p: ColorPalette) => p.status.passing,
	},
	{
		scope: "entity.name.type, entity.name.class, entity.other.inherited-class, support.type, support.class",
		color: "#070707",
		foreground: (p: ColorPalette) => p.status.pending,
	},
	{ scope: "keyword.operator", color: "#080808", foreground: (p: ColorPalette) => p.text },
	{ scope: "variable.other.property, support.type.property-name, entity.other.attribute-name", color: "#090909", foreground: (p: ColorPalette) => p.status.review },
	{ scope: "variable.parameter", color: "#0b0b0b", foreground: (p: ColorPalette) => p.status.failing },
]

const systemThemeName = "ghui"
const theme: ThemeRegistrationRaw = {
	name: systemThemeName,
	settings: syntaxRules.map(({ scope, color, fontStyle }) => ({
		...(scope ? { scope } : {}),
		settings: { foreground: color, ...(fontStyle ? { fontStyle } : {}) },
	})),
}

// Shiki applies the current palette as theme color replacements. One registered theme
// keeps TextMate's theme registry bounded across terminal palette reloads.
const paletteReplacements = (palette: ColorPalette) => Object.fromEntries(syntaxRules.map(({ color, foreground }) => [color, foreground(palette)]))

let highlighter: Promise<HighlighterCore> | undefined
const getHighlighter = () =>
	(highlighter ??= Promise.all([import("@shikijs/core"), import("@shikijs/engine-javascript")]).then(([{ createHighlighterCore }, { createJavaScriptRegexEngine }]) =>
		createHighlighterCore({ engine: createJavaScriptRegexEngine(), themes: [theme] }),
	))

const loadedGrammar = new Map<string, Promise<void>>()
const loadLanguage = (lang: string, shiki: HighlighterCore, load: () => Promise<{ default: Parameters<HighlighterCore["loadLanguage"]>[number] }>) => {
	const cached = loadedGrammar.get(lang)
	if (cached) return cached
	const pending = load().then((grammar) => shiki.loadLanguage(grammar.default))
	loadedGrammar.set(lang, pending)
	return pending
}

const loadedTheme = new Map<ThemeId, Promise<string>>()
const loadTheme = (id: Exclude<ThemeId, "system">, shiki: HighlighterCore) => {
	const cached = loadedTheme.get(id)
	if (cached) return cached
	const pending = themeLoaders[id]().then(async ({ default: theme }) => {
		if (!theme.name) throw new Error("Missing Shiki theme name: " + id)
		await shiki.loadTheme(theme)
		return theme.name
	})
	loadedTheme.set(id, pending)
	return pending
}

export interface SyntaxSpan extends TextRange {
	readonly fg?: string
	readonly italic?: boolean
	readonly bold?: boolean
}

export interface DiffSyntax {
	readonly old: ReadonlyMap<number, readonly SyntaxSpan[]>
	readonly new: ReadonlyMap<number, readonly SyntaxSpan[]>
}

interface SyntaxCacheEntry {
	readonly key: string
	readonly promise: Promise<DiffSyntax>
	resolved?: DiffSyntax
	evicted?: boolean
}

const emptySyntax: DiffSyntax = { old: new Map(), new: new Map() }
const cache = new Map<string, SyntaxCacheEntry>()
const fileEntryCache = new WeakMap<DiffFilePatch, Map<string, SyntaxCacheEntry>>()
const cacheSize = 32
const maxPatchLength = 100_000
const maxLineLength = 2_000

const themeGenerationKey = (themeId: ThemeId, generation: number) => `${themeId}:${generation}`
const syntaxCacheKey = (file: DiffFilePatch, themeId: ThemeId, generation: number) => `${file.filetype}\0${themeId}\0${generation}\0${file.patch.length}\0${Bun.hash(file.patch)}`

const rememberFileEntry = (file: DiffFilePatch, themeKey: string, entry: SyntaxCacheEntry) => {
	let byTheme = fileEntryCache.get(file)
	if (!byTheme) {
		byTheme = new Map()
		fileEntryCache.set(file, byTheme)
	}
	byTheme.set(themeKey, entry)
}

const touchCacheEntry = (entry: SyntaxCacheEntry) => {
	cache.delete(entry.key)
	cache.set(entry.key, entry)
}

export const getCachedDiffSyntax = (file: DiffFilePatch, themeId: ThemeId, generation: number): DiffSyntax | null => {
	const lang = file.filetype
	if (!lang || !grammarLoaders.has(lang) || file.patch.length > maxPatchLength) return emptySyntax
	const themeKey = themeGenerationKey(themeId, generation)
	const fastEntry = fileEntryCache.get(file)?.get(themeKey)
	if (fastEntry && !fastEntry.evicted) {
		if (!fastEntry.resolved) return null
		touchCacheEntry(fastEntry)
		return fastEntry.resolved
	}
	const key = syntaxCacheKey(file, themeId, generation)
	const entry = cache.get(key)
	if (!entry?.resolved) return null
	rememberFileEntry(file, themeKey, entry)
	touchCacheEntry(entry)
	return entry.resolved
}

export const highlightDiffFile = (file: DiffFilePatch, palette: ColorPalette, themeId: ThemeId, generation: number): Promise<DiffSyntax> => {
	const lang = file.filetype
	const load = lang ? grammarLoaders.get(lang) : undefined
	if (!lang || !load || file.patch.length > maxPatchLength) return Promise.resolve(emptySyntax)
	const themeKey = themeGenerationKey(themeId, generation)
	const fastEntry = fileEntryCache.get(file)?.get(themeKey)
	if (fastEntry && !fastEntry.evicted) {
		touchCacheEntry(fastEntry)
		return fastEntry.promise
	}
	const key = syntaxCacheKey(file, themeId, generation)
	const cached = cache.get(key)
	if (cached) {
		rememberFileEntry(file, themeKey, cached)
		touchCacheEntry(cached)
		return cached.promise
	}
	const replacements = themeId === "system" ? { colorReplacements: paletteReplacements(palette) } : {}
	const promise = (async () => {
		const shiki = await getHighlighter()
		const [shikiThemeName] = await Promise.all([themeId === "system" ? systemThemeName : loadTheme(themeId, shiki), loadLanguage(lang, shiki, load)])
		const old = new Map<number, readonly SyntaxSpan[]>()
		const updated = new Map<number, readonly SyntaxSpan[]>()
		for (const { lines } of parseDiffHunks(file)) {
			if (lines.some((line) => line.text.length > maxLineLength)) continue
			for (const [excluded, output] of [
				["addition", old],
				["deletion", updated],
			] as const) {
				const side = lines.filter((line) => line.kind !== excluded)
				const tokens = shiki.codeToTokensBase(side.map((line) => line.text).join("\n"), { lang, theme: shikiThemeName, ...replacements, tokenizeTimeLimit: 100 })
				for (const [index, line] of side.entries()) {
					let end = 0
					output.set(
						line.id,
						(tokens[index] ?? []).map((token) => {
							const start = end
							end += token.content.length
							return {
								start,
								end,
								...(token.color ? { fg: token.color } : {}),
								italic: Boolean((token.fontStyle ?? 0) > 0 && token.fontStyle! & 1),
								bold: Boolean((token.fontStyle ?? 0) > 0 && token.fontStyle! & 2),
							}
						}),
					)
				}
			}
		}
		return { old, new: updated }
	})().catch(() => emptySyntax)
	const entry: SyntaxCacheEntry = { key, promise }
	void promise.then((resolved) => {
		entry.resolved = resolved
	})
	rememberFileEntry(file, themeKey, entry)
	cache.set(key, entry)
	if (cache.size > cacheSize) {
		const oldestKey = cache.keys().next().value!
		const oldest = cache.get(oldestKey)
		if (oldest) oldest.evicted = true
		cache.delete(oldestKey)
	}
	return promise
}

export interface RenderedDiffSpan {
	readonly text: string
	readonly bg: string
	readonly fg?: string
	readonly italic?: boolean
	readonly bold?: boolean
	readonly muted?: boolean
}

const firstIntersectingSpan = (spans: readonly TextRange[], start: number) => {
	let low = 0
	let high = spans.length
	while (low < high) {
		const mid = (low + high) >>> 1
		if (spans[mid]!.end <= start) low = mid + 1
		else high = mid
	}
	return low
}

export const mergeAndSliceSpans = (
	text: string,
	slice: DiffSlice,
	syntax: readonly SyntaxSpan[],
	changes: readonly TextRange[],
	baseBg: string,
	wordBg: string,
	suffixFg?: string,
): readonly RenderedDiffSpan[] => {
	const spans: RenderedDiffSpan[] = []
	let offset = slice.start
	let syntaxIndex = firstIntersectingSpan(syntax, offset)
	let changeIndex = firstIntersectingSpan(changes, offset)
	while (offset < slice.end) {
		const token = syntax[syntaxIndex]
		const change = changes[changeIndex]
		const tokenActive = token !== undefined && token.start <= offset
		const changeActive = change !== undefined && change.start <= offset
		const end = Math.min(slice.end, (tokenActive ? token.end : token?.start) ?? Infinity, (changeActive ? change.end : change?.start) ?? Infinity)
		spans.push({
			text: text.slice(offset, end),
			bg: changeActive ? wordBg : baseBg,
			...(tokenActive && token.fg ? { fg: token.fg } : {}),
			italic: tokenActive && token.italic === true,
			bold: tokenActive && token.bold === true,
		})
		if (end === token?.end) syntaxIndex++
		if (end === change?.end) changeIndex++
		offset = end
	}
	if (slice.suffix) spans.push({ text: slice.suffix, bg: baseBg, muted: true, ...(suffixFg ? { fg: suffixFg } : {}) })
	return spans
}
