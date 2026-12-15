import { beforeAll, describe, expect, test } from "bun:test"
import { createTestRenderer } from "@opentui/core/testing"
import { createRoot } from "@opentui/react"
import { RegistryContext } from "@effect/atom-react"
import * as AtomRegistry from "effect/reactivity/AtomRegistry"
import { act } from "react"
import { noticeAtom, toastsAtom } from "../../../src/app/notice/atoms.ts"
import { createToastItem, enqueueToast } from "../../../src/app/notice/toasts.ts"
import { ToastViewport } from "../../../src/app/notice/ToastViewport.tsx"
import { useFlashNotice } from "../../../src/app/notice/useFlashNotice.ts"
import { useToastManager } from "../../../src/app/notice/useToastManager.ts"

beforeAll(() => {
	// @ts-expect-error -- React's act environment flag is intentionally global.
	globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

const stepFrame = async (renderOnce: () => Promise<void>, delay = 5) => {
	await act(async () => {
		await renderOnce()
		await new Promise<void>((resolve) => setTimeout(resolve, delay))
	})
}

describe("ToastViewport", () => {
	test("renders stacked right-aligned toast cards with tone icons above the footer", async () => {
		const setup = await createTestRenderer({ width: 80, height: 18 })
		const root = createRoot(setup.renderer)
		const toasts = [
			createToastItem("Theme: Tokyo Night", { id: 1, tone: "info" })!,
			createToastItem("Pull request URL copied", { id: 2, tone: "success" })!,
			createToastItem("GitHub API rate limit exceeded while fetching checks", { id: 3, tone: "error" })!,
		]

		act(() => {
			root.render(
				<box width={80} height={18} flexDirection="column">
					<ToastViewport toasts={toasts} terminalWidth={80} terminalHeight={18} />
				</box>,
			)
		})
		await stepFrame(setup.renderOnce)

		const frame = setup.captureCharFrame()
		const lines = frame.split("\n")
		expect(frame).toContain("│ ● Theme: Tokyo Night │")
		expect(frame).toContain("│ ✓ Pull request URL copied │")
		expect(frame).toContain("│ ✕ GitHub API rate limit exceeded while fetching")
		// Footer rows (16 = divider, 17 = footer) stay untouched
		expect(lines[16]?.trim()).toBe("")
		expect(lines[17]?.trim()).toBe("")

		act(() => root.unmount())
		setup.renderer.destroy()
	})

	test("auto-dismisses toasts and clears noticeAtom when the timer expires", async () => {
		const setup = await createTestRenderer({ width: 80, height: 16 })
		const root = createRoot(setup.renderer)
		const registry = AtomRegistry.make()

		const Harness = () => {
			const { toasts, dismissToast } = useToastManager()
			return (
				<box width={80} height={16} flexDirection="column">
					<ToastViewport toasts={toasts} terminalWidth={80} terminalHeight={16} onDismiss={dismissToast} />
				</box>
			)
		}

		act(() => {
			root.render(
				<RegistryContext.Provider value={registry}>
					<Harness />
				</RegistryContext.Provider>,
			)
		})
		await stepFrame(setup.renderOnce)

		const shortToast = createToastItem("Pull request URL copied", { id: 100, tone: "success", durationMs: 40 })!
		act(() => {
			registry.set(toastsAtom, enqueueToast([], shortToast))
			registry.set(noticeAtom, shortToast.message)
		})
		await stepFrame(setup.renderOnce, 5)
		expect(setup.captureCharFrame()).toContain("✓ Pull request URL copied")

		await stepFrame(setup.renderOnce, 80)
		expect(setup.captureCharFrame()).not.toContain("Pull request URL copied")
		expect(registry.get(toastsAtom)).toEqual([])
		expect(registry.get(noticeAtom)).toBeNull()

		act(() => root.unmount())
		registry.dispose()
		setup.renderer.destroy()
	})

	test("flashNotice pushes a toast without duplicating via noticeAtom fallback sync", async () => {
		const setup = await createTestRenderer({ width: 80, height: 16 })
		const root = createRoot(setup.renderer)
		const registry = AtomRegistry.make()
		let trigger: ReturnType<typeof useFlashNotice> | null = null

		const Harness = () => {
			const { toasts, dismissToast } = useToastManager()
			trigger = useFlashNotice()
			return (
				<box width={80} height={16} flexDirection="column">
					<ToastViewport toasts={toasts} terminalWidth={80} terminalHeight={16} onDismiss={dismissToast} />
				</box>
			)
		}

		act(() => {
			root.render(
				<RegistryContext.Provider value={registry}>
					<Harness />
				</RegistryContext.Provider>,
			)
		})
		await stepFrame(setup.renderOnce)

		act(() => {
			trigger?.("Pull request URL copied", "success")
		})
		await stepFrame(setup.renderOnce, 10)

		expect(registry.get(toastsAtom)).toHaveLength(1)
		expect(registry.get(toastsAtom)[0]?.tone).toBe("success")
		expect(setup.captureCharFrame()).toContain("│ ✓ Pull request URL copied │")

		act(() => root.unmount())
		registry.dispose()
		setup.renderer.destroy()
	})
})
