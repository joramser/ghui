import { expect, test } from "bun:test"
import type { ScrollBoxRenderable } from "@opentui/core"
import { testRender } from "@opentui/react/test-utils"
import { act, useEffect, useRef, useState } from "react"
import { buildStackedDiffFiles, PullRequestDiffState } from "../../../../src/features/pullRequests/diff/diff.js"
import { PullRequestDiffPane } from "../../../../src/features/pullRequests/diff/PullRequestDiffPane.js"
import { mergeQueuePullRequest } from "../../../fixtures/mergeQueue.js"

test("paints virtual split rows after a native scroll jump", async () => {
	const width = 60
	const height = 12
	const first = {
		name: "first.txt",
		filetype: undefined,
		patch: "@@ -1,100 +1,101 @@ first\n-old\n+new\n+added\n" + Array.from({ length: 99 }, (_, index) => ` first-${index}`).join("\n"),
	}
	const second = {
		name: "second.txt",
		filetype: undefined,
		patch: "@@ -1,100 +1,100 @@ second\n" + Array.from({ length: 100 }, (_, index) => ` second-${index}`).join("\n"),
	}
	const files = [first, second]
	const stacked = buildStackedDiffFiles(files, "split", "none", width - 1)
	const diffState = PullRequestDiffState.Ready({ files, patch: files.map((file) => file.patch).join("\n") })
	let scroll: ScrollBoxRenderable | null = null
	const clicks: unknown[] = []

	const Pane = () => {
		const ref = useRef<ScrollBoxRenderable>(null)
		const [top, setTop] = useState(0)
		useEffect(() => {
			scroll = ref.current
			const bar = scroll?.verticalScrollBar
			const onChange = ({ position }: { position: number }) => setTop(position)
			bar?.on("change", onChange)
			return () => {
				bar?.off("change", onChange)
			}
		}, [])
		return (
			<PullRequestDiffPane
				pullRequest={mergeQueuePullRequest}
				diffState={diffState}
				stackedFiles={stacked}
				scrollTop={top}
				view="split"
				whitespaceMode="show"
				paneWidth={width}
				height={height}
				loadingIndicator=""
				scrollRef={ref}
				selectedRangeAnchors={[]}
				threadAnchors={[]}
				selectedCommentAnchor={null}
				selectedCommentLabel={null}
				selectedCommentThread={[]}
				onSelectCommentLine={(row, side) => clicks.push([row, side])}
				themeId="tokyo-night"
				themeGeneration={0}
				showScrollbar
			/>
		)
	}

	const setup = await testRender(<Pane />, { width, height, useMouse: true })
	try {
		const initial = await setup.waitForFrame((frame) => frame.includes(" first-0"))
		expect(initial.split("\n")[5]?.[29]).toBe("│")
		expect(initial.split("\n")[6]?.slice(0, 29)).toBe(" ".repeat(29))
		await act(async () => {
			await setup.mockMouse.click(2, 5)
			await setup.mockMouse.click(35, 5)
		})
		expect(clicks).toEqual([
			[3, "LEFT"],
			[3, "RIGHT"],
		])
		const box = scroll as ScrollBoxRenderable | null
		expect(box?.viewport.width).toBe(59)
		expect(box?.scrollHeight).toBe(stacked[1]!.diffStartLine + stacked[1]!.diffHeight)

		await act(async () => {
			box?.scrollTo({ x: 0, y: stacked[1]!.headerLine - 1 })
		})
		const after = await setup.waitForFrame((frame) => frame.includes(" second-0"))
		expect(after.split("\n")[2]?.startsWith("─")).toBe(true)
		expect(after.split("\n")[3]).toContain("second.txt")
		expect(box?.scrollHeight).toBe(stacked[1]!.diffStartLine + stacked[1]!.diffHeight)
	} finally {
		await act(async () => {
			await setup.dispose()
		})
	}
})
