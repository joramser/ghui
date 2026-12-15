import { beforeAll, describe, expect, spyOn, test } from "bun:test"
import { act } from "react"

// Quiet React's "update outside act" warnings from atom-driven loading frames and
// timers we can't synchronously enclose. Real correctness is asserted via captured
// frames below.
//
// We also guard against React's "Cannot update a component while rendering a
// different component" warning, but allow the known-benign App-on-App case.
// That case is a cross-test atom-react timing artifact: tests run back-to-back
// in the same process, the previous RegistryProvider defers `registry.dispose()`
// by 500ms, and any in-flight runtime-atom Effect from the prior test can fire
// listeners that schedule updates on the prior App fiber while the current App
// is rendering. Both fibers report as "App". App is the root component in
// production, so this scenario cannot occur outside the test runner. If a real
// setState-during-render bug ever lands (e.g. a child component subscribes and
// the warning involves a non-App fiber), this guard will still catch it.
const originalConsoleError = console.error
console.error = (...args: unknown[]) => {
	const first = args[0]
	if (typeof first === "string" && first.includes("inside a test was not wrapped in act")) return
	if (typeof first === "string" && first.includes("Cannot update a component")) {
		if (args[1] === "App" && args[2] === "App") return
		throw new Error(first)
	}
	originalConsoleError(...args)
}

// Set env before any App-side module is loaded. Static imports above are intentionally
// limited to test-only modules — App is dynamically imported.
process.env.GHUI_MOCK_PR_COUNT = "80"
process.env.GHUI_MOCK_REPO_COUNT = "4"
process.env.GHUI_MOCK_FIXTURE_PATH = "off"
process.env.GHUI_MOCK_WORKSPACE_PREFERENCES_PATH = "off"
process.env.GHUI_PR_PAGE_SIZE = "100"

const loadApp = async () => {
	const { createTestRenderer } = await import("@opentui/core/testing")
	const { createRoot } = await import("@opentui/react")
	const { RegistryProvider } = await import("@effect/atom-react")
	const { App } = await import("../../src/app/App.tsx")
	return { createTestRenderer, createRoot, RegistryProvider, App }
}

let cached: Awaited<ReturnType<typeof loadApp>> | null = null
beforeAll(async () => {
	// @ts-expect-error — globalThis.IS_REACT_ACT_ENVIRONMENT
	globalThis.IS_REACT_ACT_ENVIRONMENT = true
	cached = await loadApp()
})

const stepFrame = async (renderOnce: () => Promise<void>) => {
	await act(async () => {
		await renderOnce()
		await new Promise<void>((resolve) => setTimeout(resolve, 1))
	})
}

const settle = async (renderOnce: () => Promise<void>, predicate: () => boolean, attempts = 60) => {
	for (let i = 0; i < attempts; i++) {
		await stepFrame(renderOnce)
		if (predicate()) return true
	}
	return false
}

const observeInbox = async (calls: string[]) => {
	const { Effect, Layer } = await import("effect")
	const { githubRuntime } = await import("../../src/services/runtime.ts")
	const { GitHubService } = await import("../../src/services/github/GitHubService.ts")
	const { MockGitHubService } = await import("../../src/services/github/MockGitHubService.ts")
	const { CacheService } = await import("../../src/services/CacheService.ts")
	const observed = Layer.effect(
		GitHubService,
		Effect.gen(function* () {
			const github = yield* GitHubService
			return GitHubService.of({
				...github,
				listPullRequestPage: (input) => {
					calls.push(input.mode)
					return github.listPullRequestPage(input)
				},
				getPullRequestDiff: (repo, n) => {
					calls.push("diff")
					return github.getPullRequestDiff(repo, n)
				},
				listPullRequestComments: (repo, n) => {
					calls.push("comments")
					return github.listPullRequestComments(repo, n)
				},
			})
		}),
	).pipe(Layer.provide(MockGitHubService.layer({ prCount: 80, repoCount: 4, username: "kitlangton" })))
	return [[githubRuntime.layer, Layer.merge(observed, CacheService.disabledLayer)]] as const
}
const setupApp = async (cols = 100, rows = 20, calls?: string[]) => {
	const initialValues = calls ? await observeInbox(calls) : undefined
	if (!cached) cached = await loadApp()
	const { createTestRenderer, createRoot, RegistryProvider, App } = cached
	const setup = await createTestRenderer({ width: cols, height: rows })
	const root = createRoot(setup.renderer)
	act(() => {
		root.render(
			<RegistryProvider initialValues={initialValues}>
				<App />
			</RegistryProvider>,
		)
	})
	const ready = await settle(setup.renderOnce, () => setup.captureCharFrame().includes("#1000"))
	if (!ready) throw new Error("App never rendered mock PRs:\n" + setup.captureCharFrame())
	return setup
}

const selectedNumber = (frame: string) => {
	const match = frame.match(/^\s*▸[^#\n]*#(\d+)/m)
	return match ? Number(match[1]) : null
}

const leftPaneNumbers = (frame: string) => {
	const numbers: number[] = []
	for (const line of frame.split("\n")) {
		const match = (line.split("│")[0] ?? line).match(/#(\d{4,})\s+/)
		if (match) numbers.push(Number.parseInt(match[1]!, 10))
	}
	return numbers
}

// Returns the screen-row index (0-based) where `prNumber` appears as a left-pane row.
const leftPaneRowOf = (frame: string, prNumber: number) => {
	const lines = frame.split("\n")
	const needle = new RegExp(`#${prNumber}\\s+`)
	for (let i = 0; i < lines.length; i++) {
		if (needle.test(lines[i]!.split("│")[0] ?? lines[i]!)) return i
	}
	return null
}

const press = async (
	mockInput: { pressArrow: (d: "up" | "down" | "left" | "right") => void; pressEnter: () => void; pressEscape: () => void; pressKey: (k: string, m?: { shift?: boolean }) => void },
	renderOnce: () => Promise<void>,
	key: { kind: "arrow"; dir: "up" | "down" | "left" | "right" } | { kind: "enter" } | { kind: "escape" } | { kind: "key"; name: string; shift?: boolean },
	settleFrames = 2,
) => {
	await act(async () => {
		if (key.kind === "arrow") mockInput.pressArrow(key.dir)
		else if (key.kind === "enter") mockInput.pressEnter()
		else if (key.kind === "escape") mockInput.pressEscape()
		else mockInput.pressKey(key.name, key.shift === undefined ? {} : { shift: key.shift })
	})
	for (let i = 0; i < settleFrames; i++) await stepFrame(renderOnce)
}

// Mock PRs rotate through four repositories. Days 8–79 give 18 per repository.
const firstWeek = [1000, 1001, 1002, 1006, 1003, 1007, 1004, 1005]
const numberFromIndex = (index: number) => firstWeek[index] ?? 1008 + Math.floor((index - 8) / 18) + ((index - 8) % 18) * 4

describe("PR list scrolling", () => {
	test("opens on my PRs with human feedback and no Issues tab", async () => {
		const { captureCharFrame, renderer, renderOnce } = await setupApp(100, 20)
		const tabsWithCounts = "MY PRs 80 │ ASSIGNED 80 │ MERGE QUEUE 5 │"
		expect(await settle(renderOnce, () => captureCharFrame().includes(tabsWithCounts)), captureCharFrame()).toBe(true)
		const frame = captureCharFrame()
		const rows = frame.split("\n")
		expect(rows[0]).toContain("─┬─")
		expect(rows[1]).toContain(tabsWithCounts)
		expect(rows[1]).toContain("@")
		expect(frame).not.toContain("HOME")
		expect(frame).not.toContain("ISSUES")
		const list = rows.slice(3).map((line) => line.split("│")[0]!)
		expect(list[0]).toContain("Today")
		expect(list[1]).toContain("#1000")
		expect(list[1]).not.toContain("repo-0")
		expect(list[2]).toContain("Yesterday")
		expect(list[1]).toContain(" • ")
		expect(list[1]).not.toContain("✉")
		expect(list[1]).toContain("auto")
		expect(frame).toContain("Assigned to @")
		expect(frame).not.toContain("REPOS")
		renderer.destroy()
	})

	test("number keys, arrows, and h/l switch between My PRs and Assigned", async () => {
		const { captureCharFrame, renderer, mockInput, renderOnce } = await setupApp(100, 20)
		const { mockUsername } = await import("../../src/services/runtime.js")
		for (const [name, assigned] of [
			["2", true],
			["1", false],
			["right", true],
			["left", false],
			["l", true],
			["h", false],
		] as const) {
			await press(mockInput, renderOnce, name === "left" || name === "right" ? { kind: "arrow", dir: name } : { kind: "key", name })
			expect(await settle(renderOnce, () => captureCharFrame().includes(assigned ? "◆ Direct" : "Yesterday")), captureCharFrame()).toBe(true)
			const frame = captureCharFrame()
			expect(frame).toContain("MY PRs 80 │ ASSIGNED 80 │")
			const prRow = leftPaneRowOf(frame, 1000)
			expect(prRow, frame).not.toBeNull()
			const titleRow = frame.split("\n")[prRow!]!.split("│")[0]!
			expect(titleRow.includes(` @${mockUsername} `), frame).toBe(assigned)
			if (assigned) expect(leftPaneRowOf(frame, 1004), frame).toBe(prRow! + 1)
		}
		await act(async () => {
			mockInput.pressTab()
		})
		await stepFrame(renderOnce)
		expect(captureCharFrame()).toContain("Yesterday")
		renderer.destroy()
	})
	test("switching tabs repeatedly never leaves rows from the other queue", async () => {
		const { captureCharFrame, renderer, mockInput, renderOnce } = await setupApp(120, 32)
		for (let cycle = 0; cycle < 10; cycle++) {
			for (const assigned of [true, false]) {
				await press(mockInput, renderOnce, { kind: "arrow", dir: assigned ? "right" : "left" })
				expect(await settle(renderOnce, () => captureCharFrame().includes(assigned ? "◆ Direct" : "Yesterday")), captureCharFrame()).toBe(true)
				const frame = captureCharFrame()
				const numbers = leftPaneNumbers(frame)
				expect(numbers, frame).toEqual([...new Set(numbers)])
				expect(numbers[0], frame).toBe(1000)
			}
		}
		renderer.destroy()
	})
	test("inbox navigation defers requests and refreshes comments on reopen and on r", async () => {
		const calls: string[] = []
		const { captureCharFrame, renderer, mockInput, renderOnce } = await setupApp(120, 32, calls)
		const key = (name: string) => press(mockInput, renderOnce, { kind: "key", name }, 4)
		try {
			for (const name of ["j", "k", "2", "1"]) await key(name)
			await act(async () => {
				await Bun.sleep(300)
			})
			expect(calls.sort()).toEqual(["assigned", "authored"])
			await key("c")
			expect(await settle(renderOnce, () => captureCharFrame().includes("Top-level discussion"))).toBe(true)
			await key("b")
			await key("c")
			expect(calls.slice(2)).toEqual(["comments", "comments"])
			await key("r")
			expect(await settle(renderOnce, () => calls.length === 5)).toBe(true)
			expect(calls.slice(2)).toEqual(["comments", "comments", "comments"])
			await key("b")
			await key("d")
			expect(await settle(renderOnce, () => captureCharFrame().includes("src/mockDiff.ts"))).toBe(true)
			expect(calls.slice(5)).toEqual(["diff"])
			await key("b")
		} finally {
			renderer.destroy()
		}
	})
	test("comments refresh every 30 seconds only while reading", async () => {
		const calls: string[] = []
		const { captureCharFrame, renderer, mockInput, renderOnce } = await setupApp(120, 32, calls)
		const intervals = spyOn(globalThis, "setInterval")
		const cleared = spyOn(globalThis, "clearInterval")
		try {
			await press(mockInput, renderOnce, { kind: "key", name: "c" })
			expect(await settle(renderOnce, () => captureCharFrame().includes("Top-level discussion"))).toBe(true)
			const index = intervals.mock.calls.findIndex(([, delay]) => delay === 30_000)
			expect(index).toBeGreaterThanOrEqual(0)
			const tick = intervals.mock.calls[index]![0]
			const timer = intervals.mock.results[index]!.value
			expect(calls.filter((call) => call === "comments")).toHaveLength(1)
			await act(async () => {
				tick()
			})
			expect(await settle(renderOnce, () => calls.filter((call) => call === "comments").length === 2)).toBe(true)
			expect(cleared.mock.calls.some(([id]) => id === timer)).toBe(false)
			await press(mockInput, renderOnce, { kind: "key", name: "b" })
			expect(cleared.mock.calls.some(([id]) => id === timer)).toBe(true)
		} finally {
			intervals.mockRestore()
			cleared.mockRestore()
			renderer.destroy()
		}
	})
	test("Ctrl+P opens the command palette from expanded details", async () => {
		const { captureCharFrame, renderer, mockInput, renderOnce } = await setupApp(120, 32)
		try {
			await press(mockInput, renderOnce, { kind: "enter" })
			expect(captureCharFrame()).not.toContain("MY PRs")
			await act(async () => {
				mockInput.pressKey("p", { ctrl: true })
			})
			expect(await settle(renderOnce, () => captureCharFrame().includes("Commands"))).toBe(true)
		} finally {
			renderer.destroy()
		}
	})
	test("comments open with the latest discussion first and keep replies together", async () => {
		const { captureCharFrame, renderer, mockInput, renderOnce } = await setupApp(120, 32)
		await press(mockInput, renderOnce, { kind: "key", name: "c" })
		expect(await settle(renderOnce, () => captureCharFrame().includes("Top-level discussion"))).toBe(true)
		const frame = captureCharFrame()
		expect(frame.indexOf("Inline review comment"), frame).toBeGreaterThan(-1)
		expect(frame.indexOf("Threaded reply"), frame).toBeGreaterThan(frame.indexOf("Inline review comment"))
		expect(frame.indexOf("Top-level discussion"), frame).toBeGreaterThan(frame.indexOf("Threaded reply"))
		renderer.destroy()
	})
	test("g m opens authored days and g i returns to assignments", async () => {
		const { captureCharFrame, renderer, mockInput, renderOnce } = await setupApp(100, 20)
		for (const name of ["g", "m"]) await press(mockInput, renderOnce, { kind: "key", name })
		expect(await settle(renderOnce, () => captureCharFrame().includes("Yesterday")), captureCharFrame()).toBe(true)
		expect(captureCharFrame()).toContain("Today")
		expect(captureCharFrame()).toContain("This week")
		for (const name of ["g", "i"]) await press(mockInput, renderOnce, { kind: "key", name })
		expect(await settle(renderOnce, () => captureCharFrame().includes("Direct")), captureCharFrame()).toBe(true)
		renderer.destroy()
	})

	test("home header stays clear of repository names when selection changes", async () => {
		const { captureCharFrame, renderer, mockInput, renderOnce } = await setupApp(100, 20)
		const header = () => captureCharFrame().split("\n")[0]
		expect(header()).not.toContain("mock-org/")
		await press(mockInput, renderOnce, { kind: "key", name: "j" })
		expect(header()).not.toContain("mock-org/")
		await press(mockInput, renderOnce, { kind: "key", name: "3" })
		expect(header()).not.toContain("mock-org/")
		await press(mockInput, renderOnce, { kind: "key", name: "1" })
		expect(header()).not.toContain("mock-org/")
		renderer.destroy()
	})
	test("palette actions open and b returns to the inbox", async () => {
		const { captureCharFrame, renderer, mockInput, renderOnce } = await setupApp(110, 24)
		for (const name of ["m", "s", "t", "x", "4"]) await press(mockInput, renderOnce, { kind: "key", name })
		expect(selectedNumber(captureCharFrame()), captureCharFrame()).toBe(1000)
		for (const [query, title] of [
			["choose theme", "Themes"],
			["merge pull request", "Merge"],
		] as const) {
			await act(async () => {
				mockInput.pressKey("p", { ctrl: true })
			})
			expect(await settle(renderOnce, () => captureCharFrame().includes("Commands")), query + captureCharFrame()).toBe(true)
			for (const name of query) await press(mockInput, renderOnce, { kind: "key", name }, 1)
			await press(mockInput, renderOnce, { kind: "enter" }, 4)
			expect(await settle(renderOnce, () => captureCharFrame().includes(title)), captureCharFrame()).toBe(true)
			await press(mockInput, renderOnce, { kind: "key", name: "b" }, 4)
			expect(
				await settle(renderOnce, () => !captureCharFrame().includes(title) && captureCharFrame().includes("MY PRs 80") && selectedNumber(captureCharFrame()) === 1000),
				captureCharFrame(),
			).toBe(true)
		}
		renderer.destroy()
	})
	test("narrow list returns to the selected PR after opening details, comments and checks", async () => {
		const { captureCharFrame, renderer, mockInput, renderOnce } = await setupApp(72, 20)
		await press(mockInput, renderOnce, { kind: "key", name: "G", shift: true }, 4)
		const selected = selectedNumber(captureCharFrame())
		expect(selected).toBe(numberFromIndex(79))
		for (const [name, title] of [
			["enter", "Review requested from"],
			["c", "Top-level discussion"],
			["a", "runs for"],
		] as const) {
			await press(mockInput, renderOnce, name === "enter" ? { kind: "enter" } : { kind: "key", name })
			expect(await settle(renderOnce, () => captureCharFrame().includes(title)), captureCharFrame()).toBe(true)
			await press(mockInput, renderOnce, { kind: "key", name: "b" }, 4)
			expect(await settle(renderOnce, () => selectedNumber(captureCharFrame()) === selected), captureCharFrame()).toBe(true)
		}
		renderer.destroy()
	})
	test("shortcuts stay on the last row while filtering and refreshing a stacked preview", async () => {
		const { captureCharFrame, renderer, mockInput, renderOnce } = await setupApp(60, 16)
		const footer = () => captureCharFrame().split("\n")[15]!
		expect(footer(), captureCharFrame()).toContain("? help")
		expect(captureCharFrame(), captureCharFrame()).toContain("Assigned to @")
		await press(mockInput, renderOnce, { kind: "key", name: "/" })
		expect(captureCharFrame().split("\n")[1]).toContain("/ █ filter")
		expect(captureCharFrame().split("\n")[14]).toBe("─".repeat(60))
		expect(footer()).toContain("enter apply filter")
		expect(footer()).toContain("esc cancel")
		for (const name of ["b", "h", "l"]) await press(mockInput, renderOnce, { kind: "key", name })
		expect(captureCharFrame().split("\n")[1]).toContain("bhl")
		await press(mockInput, renderOnce, { kind: "escape" })
		expect(await settle(renderOnce, () => footer().includes("y copy")), captureCharFrame()).toBe(true)
		await press(mockInput, renderOnce, { kind: "key", name: "r" })
		expect(footer()).toContain("y copy")
		expect(footer()).toContain("? help")
		renderer.destroy()
	})

	test("the side preview keeps the footer divider connected while filtering", async () => {
		const { captureCharFrame, renderer, mockInput, renderOnce } = await setupApp(100, 16)
		await press(mockInput, renderOnce, { kind: "key", name: "/" })
		const lines = captureCharFrame().split("\n")
		expect(lines[14], captureCharFrame()).toContain("─┴─")
		expect(lines[15], captureCharFrame()).toContain("enter apply filter  esc cancel")
		renderer.destroy()
	})
	test("the side preview follows the selected PR", async () => {
		const { captureCharFrame, renderer, mockInput, renderOnce } = await setupApp(100, 20)
		const preview = () =>
			captureCharFrame()
				.split("\n")
				.map((line) => line.split("│")[1])
				.join("\n")
		expect(selectedNumber(captureCharFrame())).toBe(numberFromIndex(0))
		expect(preview(), captureCharFrame()).toContain("#1000")
		await press(mockInput, renderOnce, { kind: "key", name: "j" })
		expect(preview(), captureCharFrame()).toContain("#1001")
		renderer.destroy()
	})

	test("the side preview keeps checks pinned while scrolling the description", async () => {
		const { captureCharFrame, renderer, mockInput, renderOnce } = await setupApp(100, 19)
		const preview = () =>
			captureCharFrame()
				.split("\n")
				.map((line) => line.split("│")[1] ?? "")
				.join("\n")
		expect(await settle(renderOnce, () => preview().includes("Align Anthropic") && preview().includes("Checks")), captureCharFrame()).toBe(true)
		const beforeScroll = preview().split("\n")
		const checksRow = beforeScroll.findIndex((line) => line.trimStart().startsWith("Checks"))
		expect(beforeScroll[checksRow + 1], captureCharFrame()).toContain("✗ check-7")
		expect(beforeScroll[16], captureCharFrame()).toContain("check-6")
		await press(mockInput, renderOnce, { kind: "key", name: "END" })
		const afterScroll = preview().split("\n")
		expect(afterScroll.slice(checksRow)).toEqual(beforeScroll.slice(checksRow))
		expect(afterScroll.slice(0, checksRow)).not.toEqual(beforeScroll.slice(0, checksRow))
		renderer.destroy()
	})

	test("details show comments summary in header without inlining comment bodies", async () => {
		const { captureCharFrame, renderOnce, renderer, mockInput } = await setupApp(120, 24)
		await press(mockInput, renderOnce, { kind: "enter" })
		expect(captureCharFrame()).toContain("Assigned to @")
		const loaded = await settle(renderOnce, () => captureCharFrame().includes("provider-supported") && captureCharFrame().includes("comments"))
		expect(loaded).toBe(true)
		const frame = captureCharFrame()
		expect(frame.indexOf("comments")).toBeLessThan(frame.indexOf("provider-supported"))
		expect(frame.indexOf("provider-supported")).toBeLessThan(frame.indexOf("Checks"))
		expect(frame).not.toContain("Top-level discussion")

		renderer.destroy()
	})

	test("expanded detail keeps description above checks even with many checks, and scrolls to checks at the bottom", async () => {
		const { Effect, Layer } = await import("effect")
		const { githubRuntime } = await import("../../src/services/runtime.js")
		const { GitHubService } = await import("../../src/services/github/GitHubService.js")
		const { MockGitHubService } = await import("../../src/services/github/MockGitHubService.js")
		const { CacheService } = await import("../../src/services/CacheService.js")
		const manyChecks = Array.from({ length: 40 }, (_, index) => ({
			name: `ci-job-${String(index).padStart(2, "0")}`,
			status: "completed" as const,
			conclusion: index === 39 ? ("failure" as const) : ("success" as const),
		}))
		const manyChecksLayer = Layer.effect(
			GitHubService,
			Effect.gen(function* () {
				const github = yield* GitHubService
				return GitHubService.of({
					...github,
					listPullRequestPage: (input) =>
						github.listPullRequestPage(input).pipe(
							Effect.map((page) => ({
								...page,
								items: page.items.map((item, idx) => (idx === 0 ? { ...item, checks: manyChecks } : item)),
							})),
						),
					getPullRequestDetails: (repo, number) =>
						github.getPullRequestDetails(repo, number).pipe(Effect.map((item) => (number === 1000 ? { ...item, checks: manyChecks } : item))),
				})
			}),
		).pipe(Layer.provide(MockGitHubService.layer({ prCount: 80, repoCount: 4, username: "kitlangton" })))
		const initialValues = [[githubRuntime.layer, Layer.merge(manyChecksLayer, CacheService.disabledLayer)]] as const
		if (!cached) cached = await loadApp()
		const { createTestRenderer, createRoot, RegistryProvider, App } = cached
		const setup = await createTestRenderer({ width: 120, height: 24 })
		const root = createRoot(setup.renderer)
		act(() => {
			root.render(
				<RegistryProvider initialValues={initialValues}>
					<App />
				</RegistryProvider>,
			)
		})
		const ready = await settle(setup.renderOnce, () => setup.captureCharFrame().includes("#1000"))
		expect(ready, setup.captureCharFrame()).toBe(true)

		try {
			await press(setup.mockInput, setup.renderOnce, { kind: "enter" })
			expect(await settle(setup.renderOnce, () => setup.captureCharFrame().includes("provider-supported")), setup.captureCharFrame()).toBe(true)
			const topFrame = setup.captureCharFrame()
			expect(topFrame).toContain("provider-supported")
			expect(topFrame).toContain("Checks")
			expect(topFrame.indexOf("provider-supported")).toBeLessThan(topFrame.indexOf("Checks"))
			expect(topFrame).not.toContain("ci-job-39")

			await press(setup.mockInput, setup.renderOnce, { kind: "key", name: "G", shift: true }, 4)
			expect(await settle(setup.renderOnce, () => setup.captureCharFrame().includes("ci-job-39")), setup.captureCharFrame()).toBe(true)
			const bottomFrame = setup.captureCharFrame()
			expect(bottomFrame).toContain("ci-job-39")
		} finally {
			setup.renderer.destroy()
		}
	})

	test("Comments and Checks keep the expanded PR header", async () => {
		const { captureCharFrame, renderOnce, renderer, mockInput } = await setupApp(120, 26)
		const prHeader = () => {
			const rows = captureCharFrame().split("\n").slice(1)
			return rows.slice(0, rows.findIndex((row) => row.startsWith("────")) + 1)
		}

		await press(mockInput, renderOnce, { kind: "enter" })
		expect(await settle(renderOnce, () => prHeader().some((row) => row.includes("3 comments")) && captureCharFrame().includes("provider-supported"))).toBe(true)
		const detailsHeader = prHeader()
		expect(detailsHeader.join("\n")).toContain("Assigned to @")

		await press(mockInput, renderOnce, { kind: "key", name: "c" })
		expect(await settle(renderOnce, () => captureCharFrame().includes("Top-level discussion"))).toBe(true)
		expect(prHeader()).toEqual(detailsHeader)

		await press(mockInput, renderOnce, { kind: "key", name: "b" })
		await press(mockInput, renderOnce, { kind: "key", name: "a" })
		expect(await settle(renderOnce, () => captureCharFrame().includes("Workflow runs for"))).toBe(true)
		expect(prHeader()).toEqual(detailsHeader)

		expect(await settle(renderOnce, () => captureCharFrame().includes("CI "))).toBe(true)
		await press(mockInput, renderOnce, { kind: "enter" })
		expect(await settle(renderOnce, () => /pull_request →|push →/.test(captureCharFrame()))).toBe(true)
		expect(prHeader()).toEqual(detailsHeader)
		renderer.destroy()
	})

	test("diff arrows preserve left/right side preference across minimized context rows", async () => {
		const { captureCharFrame, mockInput, renderOnce, renderer } = await setupApp(120, 24)
		await press(mockInput, renderOnce, { kind: "key", name: "d" }, 4)
		const loaded = await settle(renderOnce, () => captureCharFrame().includes("src/mockDiff.ts"))
		expect(loaded).toBe(true)
		expect(captureCharFrame()).not.toContain("MY PRs")
		expect(captureCharFrame()).not.toContain("ISSUES")
		expect(captureCharFrame()).not.toContain("1/2 surface")

		await press(mockInput, renderOnce, { kind: "arrow", dir: "left" })
		await press(mockInput, renderOnce, { kind: "arrow", dir: "down" })
		expect(captureCharFrame()).toContain("← -2")

		await press(mockInput, renderOnce, { kind: "arrow", dir: "down" })
		await press(mockInput, renderOnce, { kind: "arrow", dir: "down" })
		expect(captureCharFrame()).toContain("← -4")

		await press(mockInput, renderOnce, { kind: "arrow", dir: "right" })
		expect(captureCharFrame()).toContain("→ +4")
		await press(mockInput, renderOnce, { kind: "key", name: "B", shift: true })
		expect(captureCharFrame()).toContain("MY PRs")
		renderer.destroy()
	})

	test("each down/up moves selection by exactly one", async () => {
		const { mockInput, renderOnce, captureCharFrame, renderer } = await setupApp(100, 20)
		const trail: number[] = []
		for (let i = 0; i < 6; i++) {
			await press(mockInput, renderOnce, { kind: "arrow", dir: "down" })
			trail.push(selectedNumber(captureCharFrame())!)
		}
		expect(trail).toEqual([numberFromIndex(1), numberFromIndex(2), numberFromIndex(3), numberFromIndex(4), numberFromIndex(5), numberFromIndex(6)])
		for (let i = 0; i < 3; i++) {
			await press(mockInput, renderOnce, { kind: "arrow", dir: "up" })
		}
		expect(selectedNumber(captureCharFrame())).toBe(numberFromIndex(3))
		renderer.destroy()
	})

	test("each j/k moves selection by exactly one", async () => {
		const { mockInput, renderOnce, captureCharFrame, renderer } = await setupApp(100, 20)
		await press(mockInput, renderOnce, { kind: "key", name: "j" })
		expect(selectedNumber(captureCharFrame())).toBe(numberFromIndex(1))
		await press(mockInput, renderOnce, { kind: "key", name: "j" })
		expect(selectedNumber(captureCharFrame())).toBe(numberFromIndex(2))
		await press(mockInput, renderOnce, { kind: "key", name: "k" })
		expect(selectedNumber(captureCharFrame())).toBe(numberFromIndex(1))
		renderer.destroy()
	})

	test("rapid down keys advance one row each, no skips", async () => {
		const { mockInput, renderOnce, captureCharFrame, renderer } = await setupApp(100, 20)
		for (let i = 0; i < 30; i++) {
			await press(mockInput, renderOnce, { kind: "arrow", dir: "down" }, 1)
		}
		expect(selectedNumber(captureCharFrame())).toBe(numberFromIndex(30))
		expect(leftPaneNumbers(captureCharFrame())).toContain(numberFromIndex(30))
		renderer.destroy()
	})

	test("selected row stays inside the visible left pane with margin", async () => {
		// Body height for the left scrollbox is wideBodyHeight = max(8, terminalHeight - 4) = 16 here.
		// Header lines occupy rows 0..2 (header + divider + section title). Content scrollbox spans
		// roughly screen rows 3..18. Scroll-off margin is 2.
		const TERMINAL_ROWS = 20
		const BODY_TOP = 2 // first row of the body area
		const BODY_BOTTOM = TERMINAL_ROWS - 2 // last row before footer
		const SCROLL_OFF = 2

		const { mockInput, renderOnce, captureCharFrame, renderer } = await setupApp(100, TERMINAL_ROWS)

		for (let i = 0; i < 18; i++) {
			await press(mockInput, renderOnce, { kind: "arrow", dir: "down" }, 1)
		}
		const frame = captureCharFrame()
		const selected = selectedNumber(frame)
		expect(selected).toBe(numberFromIndex(18))
		const row = leftPaneRowOf(frame, selected!)
		expect(row).not.toBeNull()
		// Selection should be inside the visible body, with margin from top/bottom.
		expect(row!).toBeGreaterThanOrEqual(BODY_TOP + SCROLL_OFF - 1)
		expect(row!).toBeLessThanOrEqual(BODY_BOTTOM - SCROLL_OFF + 1)
		renderer.destroy()
	})

	test("Shift+G jumps to last and reveals it", async () => {
		const { mockInput, renderOnce, captureCharFrame, renderer } = await setupApp(100, 20)
		await press(mockInput, renderOnce, { kind: "key", name: "G", shift: true }, 4)
		const frame = captureCharFrame()
		expect(selectedNumber(frame)).toBe(numberFromIndex(79))
		expect(leftPaneNumbers(frame)).toContain(numberFromIndex(79))
		renderer.destroy()
	})

	test("gg jumps back to first and reveals it", async () => {
		const { mockInput, renderOnce, captureCharFrame, renderer } = await setupApp(100, 20)
		// First go to bottom.
		await press(mockInput, renderOnce, { kind: "key", name: "G", shift: true }, 4)
		expect(selectedNumber(captureCharFrame())).toBe(numberFromIndex(79))
		// Then gg back to top.
		await press(mockInput, renderOnce, { kind: "key", name: "g" }, 1)
		await press(mockInput, renderOnce, { kind: "key", name: "g" }, 4)
		const frame = captureCharFrame()
		expect(selectedNumber(frame)).toBe(numberFromIndex(0))
		expect(leftPaneNumbers(frame)).toContain(numberFromIndex(0))
		renderer.destroy()
	})

	test("burst of down keys without intermediate renders advances exactly that many rows", async () => {
		// This simulates auto-repeat: many keypresses arrive before React can render.
		const { mockInput, renderOnce, captureCharFrame, renderer } = await setupApp(100, 20)
		await act(async () => {
			for (let i = 0; i < 20; i++) mockInput.pressArrow("down")
		})
		// Now flush — selectedIndex should be exactly 20 (one step per press).
		for (let i = 0; i < 6; i++) await stepFrame(renderOnce)
		expect(selectedNumber(captureCharFrame())).toBe(numberFromIndex(20))
		expect(leftPaneNumbers(captureCharFrame())).toContain(numberFromIndex(20))
		renderer.destroy()
	})

	test("after refresh, pressing down still advances by one (no jump)", async () => {
		const { mockInput, renderOnce, captureCharFrame, renderer } = await setupApp(100, 20)

		// Walk down a bit so selection is mid-list.
		for (let i = 0; i < 12; i++) await press(mockInput, renderOnce, { kind: "arrow", dir: "down" }, 1)
		const beforeRefresh = selectedNumber(captureCharFrame())
		expect(beforeRefresh).toBe(numberFromIndex(12))

		// Refresh.
		await press(mockInput, renderOnce, { kind: "key", name: "r" }, 6)
		expect(selectedNumber(captureCharFrame())).toBe(beforeRefresh)

		// Single down should advance by one.
		await press(mockInput, renderOnce, { kind: "arrow", dir: "down" }, 2)
		expect(selectedNumber(captureCharFrame())).toBe(numberFromIndex(13))
		// And up returns to where we were.
		await press(mockInput, renderOnce, { kind: "arrow", dir: "up" }, 2)
		expect(selectedNumber(captureCharFrame())).toBe(numberFromIndex(12))
		renderer.destroy()
	})

	test("clearing a temporary filter restores the selected pull request by identity", async () => {
		const { mockInput, renderOnce, captureCharFrame, renderer } = await setupApp(100, 20)
		for (let i = 0; i < 5; i++) await press(mockInput, renderOnce, { kind: "key", name: "j" })
		const selectedBeforeFilter = selectedNumber(captureCharFrame())
		expect(selectedBeforeFilter).toBe(numberFromIndex(5))

		await press(mockInput, renderOnce, { kind: "key", name: "/" })
		for (const key of "1000") await press(mockInput, renderOnce, { kind: "key", name: key })
		await press(mockInput, renderOnce, { kind: "enter" }, 3)
		const filteredSelectionReady = await settle(renderOnce, () => selectedNumber(captureCharFrame()) === 1000)
		expect(filteredSelectionReady, captureCharFrame()).toBe(true)

		await press(mockInput, renderOnce, { kind: "key", name: "b" }, 3)
		const restoredSelectionReady = await settle(renderOnce, () => selectedNumber(captureCharFrame()) === selectedBeforeFilter)
		expect(restoredSelectionReady, captureCharFrame()).toBe(true)
		renderer.destroy()
	})

	test("alternating j/k bursts net out to zero displacement", async () => {
		const { mockInput, renderOnce, captureCharFrame, renderer } = await setupApp(100, 20)
		await act(async () => {
			for (let i = 0; i < 30; i++) {
				mockInput.pressKey("j")
				mockInput.pressKey("k")
			}
		})
		for (let i = 0; i < 6; i++) await stepFrame(renderOnce)
		expect(selectedNumber(captureCharFrame())).toBe(numberFromIndex(0))
		renderer.destroy()
	})

	test("arrow keys do not double-scroll: selection still moves one row at a time mid-list", async () => {
		// Regression: ScrollBox is focusable by default. If we don't disable that, arrow keys
		// scroll the scrollbox itself in addition to advancing selectedIndex via useKeyboard,
		// which makes the list "jump wildly" on long lists.
		const { mockInput, renderOnce, captureCharFrame, renderer } = await setupApp(100, 20)

		// Walk down 25 rows so the list is mid-scroll.
		for (let i = 0; i < 25; i++) await press(mockInput, renderOnce, { kind: "arrow", dir: "down" }, 1)
		expect(selectedNumber(captureCharFrame())).toBe(numberFromIndex(25))

		// One more press → exactly one PR step in the detail pane.
		await press(mockInput, renderOnce, { kind: "arrow", dir: "down" }, 2)
		expect(selectedNumber(captureCharFrame())).toBe(numberFromIndex(26))

		// Cross a repository header, then check the preceding PR is one
		// visible line above the newly selected PR (no skip).
		await press(mockInput, renderOnce, { kind: "arrow", dir: "down" }, 2)
		const frame = captureCharFrame()
		const selectedRow = leftPaneRowOf(frame, numberFromIndex(27))
		expect(selectedRow).not.toBeNull()
		const lines = frame.split("\n")
		if (selectedRow! > 5) {
			const above = lines[selectedRow! - 1]!
			expect(above.split("│")[0] ?? above).toMatch(new RegExp(`#${numberFromIndex(26)}\\s+`))
		}
		renderer.destroy()
	})

	test("] jumps to next group, [ to previous", async () => {
		const { mockInput, renderOnce, captureCharFrame, renderer } = await setupApp(100, 20)
		await press(mockInput, renderOnce, { kind: "key", name: "2" })
		expect(await settle(renderOnce, () => captureCharFrame().includes("Direct"))).toBe(true)
		const list = () =>
			captureCharFrame()
				.split("\n")
				.map((line) => line.split("│")[0]!)
		const direct = list().findIndex((line) => line.includes("Direct"))
		expect(list()[direct + 1]).toContain("mock-org/repo-0")
		expect(list()[direct + 2]).toContain("#1000")
		expect(list()[direct + 2]).not.toContain("repo-0")
		await press(mockInput, renderOnce, { kind: "key", name: "j" })
		expect(selectedNumber(captureCharFrame())).toBe(1004)
		await press(mockInput, renderOnce, { kind: "key", name: "]" }, 3)
		expect(selectedNumber(captureCharFrame())).toBe(1001)
		const team = list().findIndex((line) => line.includes("Team requests"))
		expect(team).toBeGreaterThanOrEqual(0)
		expect(list()[team + 1]).toContain("mock-org/repo-1")
		expect(list()[team + 2]).toContain("#1001")
		expect(list()[team + 2]).not.toContain("repo-1")
		await press(mockInput, renderOnce, { kind: "key", name: "[" }, 3)
		expect(selectedNumber(captureCharFrame())).toBe(numberFromIndex(0))
		renderer.destroy()
	})

	test("Merge Queue tab opens with 3 and g q, shows positions and state, and supports dequeue via x", async () => {
		const { mockInput, renderOnce, captureCharFrame, renderer } = await setupApp(120, 26)
		try {
			expect(await settle(renderOnce, () => captureCharFrame().includes("MERGE QUEUE 5 │")), captureCharFrame()).toBe(true)

			// Switch to Merge Queue with 3
			await press(mockInput, renderOnce, { kind: "key", name: "3" }, 4)
			expect(await settle(renderOnce, () => captureCharFrame().includes("Merge queue #1")), captureCharFrame()).toBe(true)
			const queueFrame = captureCharFrame()
			expect(queueFrame).toContain("◆ mock-org/repo-0")
			expect(queueFrame).toContain("#2000")
			expect(queueFrame).toContain("#2001")
			expect(queueFrame).toContain("Merge queue #1 (main)")
			expect(queueFrame).toContain("x dequeue")

			// Switch away with 1 and return with g q
			await press(mockInput, renderOnce, { kind: "key", name: "1" }, 4)
			expect(await settle(renderOnce, () => captureCharFrame().includes("Yesterday")), captureCharFrame()).toBe(true)
			for (const name of ["g", "q"]) await press(mockInput, renderOnce, { kind: "key", name }, 3)
			expect(await settle(renderOnce, () => captureCharFrame().includes("Merge queue #1")), captureCharFrame()).toBe(true)

			// Press x to open dequeue confirmation modal, cancel with b
			await press(mockInput, renderOnce, { kind: "key", name: "x" }, 3)
			expect(await settle(renderOnce, () => captureCharFrame().includes("Dequeue  #2000")), captureCharFrame()).toBe(true)
			await press(mockInput, renderOnce, { kind: "key", name: "b" }, 3)
			expect(await settle(renderOnce, () => !captureCharFrame().includes("Dequeue  #2000")), captureCharFrame()).toBe(true)

			// Press x then enter to actually dequeue #2000 and refresh count to 4
			await press(mockInput, renderOnce, { kind: "key", name: "x" }, 3)
			expect(await settle(renderOnce, () => captureCharFrame().includes("Dequeue  #2000")), captureCharFrame()).toBe(true)
			await press(mockInput, renderOnce, { kind: "enter" }, 6)
			expect(await settle(renderOnce, () => captureCharFrame().includes("MERGE QUEUE 4 │")), captureCharFrame()).toBe(true)
			const afterDequeue = captureCharFrame()
			const listBody = afterDequeue.split("\n").slice(3).join("\n")
			expect(leftPaneNumbers(listBody), afterDequeue).toEqual([2001, 2002, 2010, 2011])
			expect(afterDequeue).toContain("Merge queue #1 (main)")
		} finally {
			renderer.destroy()
		}
	})

	test("t opens the Labels modal from list and detail views without leaking into the query", async () => {
		const { mockInput, renderOnce, captureCharFrame, renderer } = await setupApp(120, 26)
		try {
			expect(captureCharFrame()).toContain("t labels")

			await press(mockInput, renderOnce, { kind: "key", name: "t" }, 3)
			expect(await settle(renderOnce, () => captureCharFrame().includes("Labels │ filter labels")), captureCharFrame()).toBe(true)
			await press(mockInput, renderOnce, { kind: "escape" }, 3)
			expect(await settle(renderOnce, () => !captureCharFrame().includes("Labels │")), captureCharFrame()).toBe(true)

			await press(mockInput, renderOnce, { kind: "enter" }, 3)
			expect(await settle(renderOnce, () => captureCharFrame().includes("b back")), captureCharFrame()).toBe(true)
			expect(captureCharFrame()).toContain("t labels")

			await press(mockInput, renderOnce, { kind: "key", name: "t" }, 3)
			expect(await settle(renderOnce, () => captureCharFrame().includes("Labels │ filter labels")), captureCharFrame()).toBe(true)
			await press(mockInput, renderOnce, { kind: "escape" }, 3)
			expect(await settle(renderOnce, () => !captureCharFrame().includes("Labels │")), captureCharFrame()).toBe(true)
		} finally {
			renderer.destroy()
		}
	})
})
