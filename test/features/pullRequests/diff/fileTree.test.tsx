import { describe, expect, test } from "bun:test"
import { testRender } from "@opentui/react/test-utils"
import { act } from "react"
import type { DiffFilePatch } from "../../../../src/features/pullRequests/diff/diff.js"
import { DiffFilePanel } from "../../../../src/features/pullRequests/diff/DiffFilePanel.js"
import { fileIconForPath, folderIcon } from "../../../../src/features/pullRequests/diff/fileIcons.js"
import { ancestorDirPathsForFile, buildDiffFileTree, orderDiffFilesInTreeOrder } from "../../../../src/features/pullRequests/diff/fileTree.js"

const patchFile = (name: string, patch = "@@ -1,1 +1,2 @@\n a\n+b"): DiffFilePatch => ({ name, filetype: undefined, patch })

describe("file icons", () => {
	test("maps common filetypes and special filenames to single-cell glyphs", () => {
		const samples = ["src/app.ts", "src/view.tsx", "server/pipelines.py", "src/main.rs", "cmd/main.go", "Dockerfile", "Makefile", "package.json", ".zshrc", "unknown.xyz"]
		const icons = samples.map(fileIconForPath)
		for (const icon of [...icons, folderIcon(false), folderIcon(true)]) {
			expect(icon.glyph).toHaveLength(1)
			expect(Bun.stringWidth(icon.glyph)).toBe(1)
		}
		expect(icons[0]!.glyph).not.toBe(icons[2]!.glyph)
		expect(icons[2]!.glyph).not.toBe(icons[3]!.glyph)
		expect(icons[5]!.glyph).not.toBe(icons[9]!.glyph)
	})
})

describe("diff file tree", () => {
	test("compacts single-child directories, sorts dirs before files, and preserves file indices", () => {
		const files = [
			patchFile("README.md"),
			patchFile("mcp/server/src/mcp_server/firestore/pipelines.py"),
			patchFile("mcp/server/tests/test_pipelines.py"),
			patchFile("mcp/server/src/mcp_server/firestore/queries.py"),
		]
		const rows = buildDiffFileTree(files)
		expect(
			rows.map((row) => (row.kind === "dir" ? `${"  ".repeat(row.depth)}dir:${row.label}(${row.fileCount})` : `${"  ".repeat(row.depth)}file:${row.label}#${row.index}`)),
		).toEqual([
			"dir:mcp/server(3)",
			"  dir:src/mcp_server/firestore(2)",
			"    file:pipelines.py#1",
			"    file:queries.py#3",
			"  dir:tests(1)",
			"    file:test_pipelines.py#2",
			"file:README.md#0",
		])
		expect(orderDiffFilesInTreeOrder(files).map((file) => file.name)).toEqual([
			"mcp/server/src/mcp_server/firestore/pipelines.py",
			"mcp/server/src/mcp_server/firestore/queries.py",
			"mcp/server/tests/test_pipelines.py",
			"README.md",
		])
	})

	test("hides descendants of collapsed directories and reports ancestor paths", () => {
		const files = [patchFile("mcp/server/src/a.py"), patchFile("mcp/server/tests/b.py")]
		const collapsed = new Set(["mcp/server/src"])
		const rows = buildDiffFileTree(files, collapsed)
		expect(rows.map((row) => (row.kind === "dir" ? `dir:${row.path}:${row.collapsed}` : `file:${row.label}`))).toEqual([
			"dir:mcp/server:false",
			"dir:mcp/server/src:true",
			"dir:mcp/server/tests:false",
			"file:b.py",
		])
		expect(ancestorDirPathsForFile(files, 0)).toEqual(["mcp/server", "mcp/server/src"])
	})

	test("renders file tree with icons and toggles directories on click", async () => {
		const files = [patchFile("mcp/server/src/pipelines.py"), patchFile("mcp/server/tests/test_pipelines.py")]
		const selected: number[] = []
		const setup = await testRender(
			<DiffFilePanel
				files={files}
				currentFileIndex={0}
				width={34}
				height={12}
				pickerActive={false}
				pickerQuery=""
				pickerSelectedIndex={0}
				pickerResults={[]}
				onSelectFile={(index) => selected.push(index)}
			/>,
			{ width: 34, height: 12, useMouse: true },
		)
		try {
			const frame = await setup.waitForFrame((text) => text.includes("pipelines.py"))
			expect(frame).toContain("mcp/server")
			expect(frame).toContain(fileIconForPath("pipelines.py").glyph)
			expect(frame).toContain("test_pipelines.py")

			// Click the `tests` directory row (row 0 title, row 1 divider, row 2 mcp/server, row 3 src, row 4 pipelines.py, row 5 tests)
			await act(async () => {
				await setup.mockMouse.click(4, 5)
			})
			const collapsedFrame = await setup.waitForFrame((text) => !text.includes("test_pipelines.py"))
			expect(collapsedFrame).toContain("▸")

			// Click `pipelines.py` (row 4) to select file index 0
			await act(async () => {
				await setup.mockMouse.click(4, 4)
			})
			expect(selected).toEqual([0])
		} finally {
			await act(async () => {
				await setup.dispose()
			})
		}
	})

	test("scrolls independently with mouse wheel and shows added file status badge", async () => {
		const files = Array.from({ length: 12 }, (_, index) =>
			patchFile(
				`src/file-${String(index).padStart(2, "0")}.ts`,
				index === 0 ? "--- /dev/null\n+++ b/src/file-00.ts\n@@ -0,0 +1 @@\n+export const x = 1" : "@@ -1,1 +1,2 @@\n a\n+b",
			),
		)
		const setup = await testRender(
			<DiffFilePanel
				files={files}
				currentFileIndex={0}
				width={30}
				height={8}
				pickerActive={false}
				pickerQuery=""
				pickerSelectedIndex={0}
				pickerResults={[]}
				onSelectFile={() => {}}
			/>,
			{ width: 30, height: 8, useMouse: true },
		)
		try {
			const initial = await setup.waitForFrame((text) => text.includes("file-00.ts"))
			expect(initial).toContain(" A ")
			expect(initial).not.toContain("file-11.ts")

			await act(async () => {
				await setup.mockMouse.scroll(4, 3, "down")
				await setup.mockMouse.scroll(4, 3, "down")
				await setup.mockMouse.scroll(4, 3, "down")
			})
			const scrolled = await setup.waitForFrame((text) => text.includes("file-11.ts"))
			expect(scrolled).toContain("file-11.ts")
		} finally {
			await act(async () => {
				await setup.dispose()
			})
		}
	})
})
