import { describe, expect, test } from "bun:test"
import { DEFAULT_TOAST_DURATION_MS, ERROR_TOAST_DURATION_MS } from "../../../src/app/notice/atoms.ts"
import { computeToastLayouts, createToastItem, dismissToastById, enqueueToast, inferToastTone, wrapToastText } from "../../../src/app/notice/toasts.ts"
import { computeHeaderDerivations } from "../../../src/app/workspace/headerDerivations.ts"
import { RetryProgress } from "../../../src/item/retry.ts"

describe("toast state and layout", () => {
	test("infers tones and strips redundant success checkmarks", () => {
		expect(inferToastTone("✓ Refreshed")).toBe("success")
		expect(inferToastTone("Refresh failed; showing cached data")).toBe("error")
		expect(inferToastTone("Can't edit this comment")).toBe("error")
		expect(inferToastTone("Theme: Tokyo Night")).toBe("info")

		const refreshed = createToastItem("✓ Refreshed", { id: 1 })
		expect(refreshed).toEqual({
			id: 1,
			message: "Refreshed",
			tone: "success",
			durationMs: DEFAULT_TOAST_DURATION_MS,
		})

		const failed = createToastItem("GitHub unavailable", { id: 2, tone: "error" })
		expect(failed?.durationMs).toBe(ERROR_TOAST_DURATION_MS)
		expect(createToastItem("   ")).toBeNull()
	})

	test("deduplicates identical active toasts and caps the visible stack", () => {
		const first = createToastItem("Pull request URL copied", { id: 1, tone: "success" })!
		const second = createToastItem("Theme: Nord", { id: 2, tone: "info" })!
		const repeatFirst = createToastItem("Pull request URL copied", { id: 3, tone: "success" })!
		const third = createToastItem("Comment updated", { id: 4, tone: "success" })!
		const fourth = createToastItem("Refresh failed", { id: 5, tone: "error" })!

		let list = enqueueToast([], first)
		list = enqueueToast(list, second)
		list = enqueueToast(list, repeatFirst)
		expect(list.map((item) => item.id)).toEqual([2, 3])

		list = enqueueToast(list, third)
		list = enqueueToast(list, fourth)
		expect(list.map((item) => item.id)).toEqual([3, 4, 5])
		expect(dismissToastById(list, 4).map((item) => item.id)).toEqual([3, 5])
	})

	test("wraps long messages and truncates overflow with an ellipsis", () => {
		expect(wrapToastText("Pull request URL copied", 30, 3)).toEqual(["Pull request URL copied"])
		expect(wrapToastText("one two three four five six seven eight nine ten", 12, 3)).toEqual(["one two", "three four", "five six se…"])
		expect(wrapToastText("https://github.com/owner/repo/pull/1234567890", 20, 3)).toEqual(["https://github.com/o", "wner/repo/pull/12345", "67890"])
	})

	test("anchors stacked toast cards bottom-right above the footer and drops overflow on short terminals", () => {
		const older = createToastItem("Theme: Nord", { id: 1, tone: "info" })!
		const newer = createToastItem("Pull request URL copied", { id: 2, tone: "success" })!
		const layouts = computeToastLayouts([older, newer], 100, 24)

		expect(layouts).toHaveLength(2)
		const [topCard, bottomCard] = layouts
		expect(bottomCard!.toast.id).toBe(2)
		expect(bottomCard!.height).toBe(3)
		// Footer at row 23, divider at row 22, 1 breathing row at row 21 -> card occupies rows 18..20.
		expect(bottomCard!.top).toBe(18)
		expect(bottomCard!.left + bottomCard!.width).toBe(99)

		expect(topCard!.toast.id).toBe(1)
		expect(topCard!.top).toBe(15)
		expect(topCard!.left + topCard!.width).toBe(99)

		// On an ultra-short terminal, only the newest toast that fits below the header is kept.
		const tight = computeToastLayouts([older, newer], 100, 9)
		expect(tight.map((card) => card.toast.id)).toEqual([2])
	})

	test("header keeps @username instead of flashing notices", () => {
		const header = computeHeaderDerivations({
			username: "jorge",
			filterMode: false,
			visibleFilterText: "",
			filterPlaceholder: "filter",
			retryProgress: RetryProgress.Idle(),
			loadingIndicator: null,
			availableWidth: 40,
		})
		expect(header.headerRight).toBe("@jorge")

		const squeezed = computeHeaderDerivations({
			username: "jorge",
			filterMode: true,
			visibleFilterText: "very-long-filter-query",
			filterPlaceholder: "filter",
			retryProgress: RetryProgress.Idle(),
			loadingIndicator: null,
			availableWidth: 10,
		})
		expect(squeezed.headerRight.length).toBeLessThanOrEqual(10)
		expect(squeezed.headerRight.endsWith("█")).toBe(true)

		expect(
			computeHeaderDerivations({
				username: "jorge",
				filterMode: false,
				visibleFilterText: "",
				filterPlaceholder: "filter",
				retryProgress: RetryProgress.Idle(),
				loadingIndicator: null,
				availableWidth: 0,
			}).headerRight,
		).toBe("")
	})
})
