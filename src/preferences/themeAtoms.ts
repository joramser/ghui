import { Effect } from "effect"
import * as Atom from "effect/reactivity/Atom"
import type { AvatarMode } from "./avatarMode.js"
import { detectSystemAppearance } from "./systemAppearance.js"
import { resolveThemeId, type ThemeConfig } from "./themeConfig.js"
import { loadStoredStartupConfig } from "./themeStore.js"
import { setActiveTheme, type ThemeId, type ThemeTone } from "./colors.js"
import type { DiffWhitespaceMode } from "./diffWhitespaceMode.js"

const startupConfig = await Effect.runPromise(loadStoredStartupConfig)
const initialAppearance: ThemeTone = startupConfig.themeConfig.mode === "system" ? await detectSystemAppearance() : "dark"
const initialId = resolveThemeId(startupConfig.themeConfig, initialAppearance)

// Mutates the shared theme registry so any module that reads colors.* during
// startup sees the resolved theme. Must run before any UI module loads.
setActiveTheme(initialId)

export const initialThemeConfig: ThemeConfig = startupConfig.themeConfig
export const initialDiffWhitespaceMode: DiffWhitespaceMode = startupConfig.diffWhitespaceMode

export const themeConfigAtom = Atom.make<ThemeConfig>(startupConfig.themeConfig).pipe(Atom.keepAlive)
export const systemAppearanceAtom = Atom.make<ThemeTone>(initialAppearance).pipe(Atom.keepAlive)
export const themeIdAtom = Atom.make<ThemeId>(initialId).pipe(Atom.keepAlive)
export const showScrollbarsAtom = Atom.make(startupConfig.showScrollbars).pipe(Atom.keepAlive)
export const avatarModeAtom = Atom.make<AvatarMode>(startupConfig.avatarMode).pipe(Atom.keepAlive)
