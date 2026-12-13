import { Layer } from "effect"
import * as Atom from "effect/reactivity/Atom"
import { config } from "./config.js"
import { Observability } from "./observability.js"
import { BrowserOpener } from "./BrowserOpener.js"
import { CacheService } from "./CacheService.js"
import { Clipboard } from "./Clipboard.js"
import { EditorOpener } from "./EditorOpener.js"
import { CommandRunner } from "./CommandRunner.js"
import { GitHubService } from "./github/GitHubService.js"

const parseOptionalPositiveInt = (value: string | undefined, fallback: number | null) => {
	if (value === undefined) return fallback
	const parsed = Number.parseInt(value, 10)
	return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

export const mockPrCount = parseOptionalPositiveInt(process.env.GHUI_MOCK_PR_COUNT, null)
export const mockRepository = process.env.GHUI_MOCK_REPOSITORY?.trim() || null
export const mockUsername = process.env.GHUI_MOCK_USERNAME?.trim() || (mockPrCount !== null ? "kitlangton" : undefined)

export const pullRequestPageSize = Math.min(100, parseOptionalPositiveInt(process.env.GHUI_PR_PAGE_SIZE, config.prPageSize) ?? config.prPageSize)

const githubServiceLayer =
	mockPrCount !== null
		? (await import("./github/MockGitHubService.js")).MockGitHubService.layer({
				prCount: mockPrCount,
				repoCount: parseOptionalPositiveInt(process.env.GHUI_MOCK_REPO_COUNT, 4) ?? 4,
				repository: mockRepository,
				...(mockUsername ? { username: mockUsername } : {}),
			})
		: GitHubService.layerNoDeps

const cacheServiceLayer = mockPrCount !== null ? CacheService.disabledLayer : CacheService.layerFromPath(config.cachePath)

const editorOpenerLayer = mockPrCount !== null ? EditorOpener.mockLayer : EditorOpener.layerNoDeps

export const githubRuntime = Atom.runtime(
	Layer.mergeAll(githubServiceLayer, cacheServiceLayer, Clipboard.layerNoDeps, BrowserOpener.layerNoDeps, editorOpenerLayer).pipe(
		Layer.provide(CommandRunner.layer),
		Layer.provideMerge(Observability.layer),
	),
)
