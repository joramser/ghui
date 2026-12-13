import { afterEach, describe, expect, test } from "bun:test"
import { mkdtemp, rm, utimes } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { TerminalCapabilities } from "@opentui/core"
import { createTestRenderer } from "@opentui/core/testing"
import { createRoot } from "@opentui/react"
import { act } from "react"
import type { PullRequestComment, PullRequestItem } from "../../src/features/pullRequests/model/domain.js"
import { AvatarImage, avatarCacheFilePath, createIdenticonPixels, loadOrFetchAvatarBytes, resolveAvatarSupport, resolveRemoteAvatarUrl } from "../../src/ui/avatars.tsx"
import { CommentsPane, orderCommentsForDisplay } from "../../src/features/pullRequests/comments/CommentsPane.tsx"
import { DetailHeader, getDetailHeaderHeight } from "../../src/features/pullRequests/detail/DetailsPane.tsx"

// @ts-expect-error — globalThis.IS_REACT_ACT_ENVIRONMENT
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const tempDirs: string[] = []

afterEach(async () => {
	await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

const makeTempDir = async () => {
	const dir = await mkdtemp(join(tmpdir(), "ghui-avatar-test-"))
	tempDirs.push(dir)
	return dir
}

const baseCapabilities: TerminalCapabilities = {
	kitty_keyboard: true,
	kitty_graphics: false,
	rgb: true,
	ansi256: true,
	unicode: "unicode",
	sgr_pixels: false,
	color_scheme_updates: false,
	explicit_width: false,
	scaled_text: false,
	sixel: false,
	focus_tracking: true,
	sync: true,
	bracketed_paste: true,
	hyperlinks: true,
	osc52: true,
	osc52_support: "supported",
	notifications: false,
	explicit_cursor_positioning: false,
	remote: false,
	program_status: false,
	multiplexer: "none",
	terminal: { name: "ghostty", version: "1.0.0", from_xtversion: true },
}

const samplePullRequest: PullRequestItem = {
	repository: "mock-org/repo-0",
	author: "mira",
	headRefOid: "deadbeef",
	headRefName: "feat/avatars",
	baseRefName: "main",
	defaultBranchName: "main",
	number: 42,
	title: "Try terminal avatars",
	body: "Testing avatar rendering.",
	labels: [],
	additions: 12,
	deletions: 3,
	changedFiles: 2,
	state: "open",
	reviewStatus: "review",
	checkStatus: "passing",
	checkSummary: "3/3",
	checks: [],
	autoMergeEnabled: false,
	detailLoaded: true,
	createdAt: new Date(Date.now() - 3_600_000),
	updatedAt: new Date(Date.now() - 1_800_000),
	closedAt: null,
	url: "https://github.com/mock-org/repo-0/pull/42",
}

const sampleComments: readonly PullRequestComment[] = [
	{
		_tag: "comment",
		id: "c1",
		author: "mira",
		body: "Looks good from here!",
		createdAt: new Date(Date.now() - 600_000),
		url: null,
	},
]

describe("resolveAvatarSupport", () => {
	test("gates avatars off by default when only blocks fallback is available", () => {
		expect(resolveAvatarSupport({ capabilities: null, hasResolution: false, envOverride: undefined })).toEqual({
			enabled: false,
			protocol: "blocks",
		})
		expect(resolveAvatarSupport({ capabilities: baseCapabilities, hasResolution: true, envOverride: undefined })).toEqual({
			enabled: false,
			protocol: "blocks",
		})
	})

	test("enables avatars automatically for kitty and sixel with pixel resolution", () => {
		expect(
			resolveAvatarSupport({
				capabilities: { ...baseCapabilities, kitty_graphics: true },
				hasResolution: false,
				envOverride: undefined,
			}),
		).toEqual({ enabled: true, protocol: "kitty" })

		expect(
			resolveAvatarSupport({
				capabilities: { ...baseCapabilities, sixel: true },
				hasResolution: true,
				envOverride: undefined,
			}),
		).toEqual({ enabled: true, protocol: "sixel" })
	})

	test("honors configuredMode and lets GHUI_AVATARS override it", () => {
		expect(
			resolveAvatarSupport({
				capabilities: { ...baseCapabilities, kitty_graphics: true },
				hasResolution: true,
				configuredMode: "off",
				envOverride: undefined,
			}),
		).toEqual({ enabled: false, protocol: "blocks" })

		expect(
			resolveAvatarSupport({
				capabilities: baseCapabilities,
				hasResolution: false,
				configuredMode: "blocks",
				envOverride: undefined,
			}),
		).toEqual({ enabled: true, protocol: "blocks" })

		expect(
			resolveAvatarSupport({
				capabilities: { ...baseCapabilities, kitty_graphics: true },
				hasResolution: true,
				configuredMode: "auto",
				envOverride: "off",
			}),
		).toEqual({ enabled: false, protocol: "blocks" })
	})
})

describe("resolveRemoteAvatarUrl", () => {
	test("prefers explicit avatarUrl, falls back to github login png, and skips bots/placeholders", () => {
		const prevMock = process.env.GHUI_MOCK_PR_COUNT
		const prevSource = process.env.GHUI_AVATAR_SOURCE
		delete process.env.GHUI_MOCK_PR_COUNT
		delete process.env.GHUI_AVATAR_SOURCE
		try {
			expect(resolveRemoteAvatarUrl("mira", "https://avatars.githubusercontent.com/u/1?s=64&v=4")).toBe("https://avatars.githubusercontent.com/u/1?s=64&v=4")
			expect(resolveRemoteAvatarUrl("mira")).toBe("https://github.com/mira.png?size=64")
			expect(resolveRemoteAvatarUrl("dependabot[bot]")).toBeNull()
			expect(resolveRemoteAvatarUrl("you")).toBeNull()
			expect(resolveRemoteAvatarUrl("unknown")).toBeNull()

			process.env.GHUI_MOCK_PR_COUNT = "10"
			expect(resolveRemoteAvatarUrl("mira", "https://avatars.githubusercontent.com/u/1?s=64&v=4")).toBeNull()
		} finally {
			if (prevMock === undefined) delete process.env.GHUI_MOCK_PR_COUNT
			else process.env.GHUI_MOCK_PR_COUNT = prevMock
			if (prevSource === undefined) delete process.env.GHUI_AVATAR_SOURCE
			else process.env.GHUI_AVATAR_SOURCE = prevSource
		}
	})
})

describe("loadOrFetchAvatarBytes", () => {
	test("caches fetched bytes on disk, skips network on fresh hit, and falls back to stale disk cache when offline", async () => {
		const cacheDir = await makeTempDir()
		const url = "https://avatars.githubusercontent.com/u/42?s=64&v=4"
		const initialBytes = new Uint8Array([1, 2, 3, 4])
		const refreshedBytes = new Uint8Array([5, 6, 7, 8])
		let fetchCount = 0

		const first = await loadOrFetchAvatarBytes({
			url,
			cacheDir,
			fetchImpl: async () => {
				fetchCount += 1
				return new Response(initialBytes, { status: 200 })
			},
		})
		expect(first).toEqual(initialBytes)
		expect(fetchCount).toBe(1)

		// Wait briefly for the async background disk write to settle.
		const diskFile = avatarCacheFilePath(cacheDir, url)
		await Bun.sleep(20)
		expect(await Bun.file(diskFile).exists()).toBe(true)

		// Fresh cache hit does not invoke fetch.
		const cached = await loadOrFetchAvatarBytes({
			url,
			cacheDir,
			fetchImpl: async () => {
				fetchCount += 1
				return new Response(refreshedBytes, { status: 200 })
			},
		})
		expect(cached).toEqual(initialBytes)
		expect(fetchCount).toBe(1)

		// Expired cache falls back to stale bytes if offline, then refreshes when online.
		const past = new Date(Date.now() - 10_000)
		await utimes(diskFile, past, past)
		const offlineFallback = await loadOrFetchAvatarBytes({
			url,
			cacheDir,
			ttlMs: 1_000,
			fetchImpl: async () => {
				fetchCount += 1
				throw new Error("offline")
			},
		})
		expect(offlineFallback).toEqual(initialBytes)
		expect(fetchCount).toBe(2)

		const onlineRefresh = await loadOrFetchAvatarBytes({
			url,
			cacheDir,
			ttlMs: 1_000,
			fetchImpl: async () => {
				fetchCount += 1
				return new Response(refreshedBytes, { status: 200 })
			},
		})
		expect(onlineRefresh).toEqual(refreshedBytes)
		expect(fetchCount).toBe(3)
	})
})

describe("createIdenticonPixels", () => {
	test("builds a deterministic symmetric RGBA buffer with rounded transparent corners", () => {
		const size = 48
		const a = createIdenticonPixels("mira", size)
		const b = createIdenticonPixels("MIRA", size)
		const c = createIdenticonPixels("devon", size)

		expect(a.length).toBe(size * size * 4)
		expect(a).toEqual(b)
		expect(a).not.toEqual(c)
		// Top-left corner pixel is outside the rounded-square mask.
		expect(a[3]).toBe(0)
		// Center pixel is opaque.
		const centerAlpha = a[(Math.floor(size / 2) * size + Math.floor(size / 2)) * 4 + 3]
		expect(centerAlpha).toBe(255)
	})
})

describe("avatar UI integration", () => {
	test("renders DetailHeader and CommentsPane with forced blocks avatars without changing header height", async () => {
		const previousOverride = process.env.GHUI_AVATARS
		process.env.GHUI_AVATARS = "blocks"
		const setup = await createTestRenderer({ width: 72, height: 18 })
		const root = createRoot(setup.renderer)

		try {
			const ordered = orderCommentsForDisplay(sampleComments)
			const headerHeight = getDetailHeaderHeight(samplePullRequest, 72)

			act(() => {
				root.render(
					<box width={72} height={18} flexDirection="column">
						<AvatarImage login="mira" width={2} height={1} protocol="blocks" />
						<box height={headerHeight} flexDirection="column">
							<DetailHeader pullRequest={samplePullRequest} contentWidth={70} paneWidth={72} loadingIndicator="⠋" />
						</box>
						<CommentsPane
							item={samplePullRequest}
							comments={sampleComments}
							orderedComments={ordered}
							loadState={{ status: "ready" }}
							selectedIndex={0}
							contentWidth={70}
							paneWidth={72}
							height={6}
							loadingIndicator="⠋"
							themeGeneration={0}
							showScrollbar={false}
							showSubjectHeader={false}
						/>
					</box>,
				)
			})

			await act(async () => {
				await setup.renderOnce()
			})

			const frame = setup.captureCharFrame()
			expect(frame).toContain("#42 by mira")
			expect(frame).toContain("feat/avatars")
			expect(frame).toContain("Looks good from here!")
		} finally {
			act(() => {
				root.unmount()
			})
			setup.renderer.destroy()
			if (previousOverride === undefined) delete process.env.GHUI_AVATARS
			else process.env.GHUI_AVATARS = previousOverride
		}
	})
})
