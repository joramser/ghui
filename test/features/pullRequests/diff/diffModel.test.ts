import { describe, expect, test } from "bun:test"
import { colors, isHexColor, mixHex, surfaceBackground, themeDefinitions } from "../../../../src/preferences/colors.js"
import { diffLanguage } from "../../../../src/features/pullRequests/diff/diffLanguage.js"
import {
	adjacentDiffHunkTarget,
	buildStackedDiffFiles,
	diffAnchorAtRenderLine,
	diffFileStatus,
	formatDiffSelectionForCopy,
	getStackedDiffCommentAnchors,
	type DiffFilePatch,
} from "../../../../src/features/pullRequests/diff/diff.js"
import { diffViewport, expandDiffTabs, layoutDiffFile, sliceDiffText, splitDiffWidths } from "../../../../src/features/pullRequests/diff/diffModel.js"
import { diffLineGutter } from "../../../../src/features/pullRequests/diff/DiffRowView.js"
import { getCachedDiffSyntax, highlightDiffFile, mergeAndSliceSpans } from "../../../../src/features/pullRequests/diff/syntaxHighlight.js"
import { wordDiff } from "../../../../src/features/pullRequests/diff/wordDiff.js"

const file = (patch: string, filetype = "typescript"): DiffFilePatch => ({ name: "test.ts", patch, filetype })
const change = file("@@ -12,2 +20,3 @@ function name\n unchanged\n-const old = 1\n+const next = 1\n+inserted")

describe("diff row model", () => {
	test("keeps hunk headers and dual line numbers in unified mode", () => {
		const { digits, rows } = layoutDiffFile(change, "unified", "none", 80)
		expect(rows[0]).toEqual({ kind: "hunk-header", header: "@@ -12,2 +20,3 @@", context: " function name" })
		const gutters = rows.flatMap((row) => (row.kind === "unified-line" ? [diffLineGutter(row.cell, digits, "unified")] : []))
		expect(gutters).toEqual([" 12 20   ", " 13    - ", "    21 + ", "    22 + "])
		const secondHunk = layoutDiffFile(file(change.patch + "\n@@ -30 +40 @@\n more"), "unified", "none", 80)
		expect(secondHunk.rows.filter((row) => row.kind === "hunk-header")).toHaveLength(2)
	})

	test("reserves the center column and pads unmatched split rows", () => {
		const { rows } = layoutDiffFile(change, "split", "none", 80)
		expect(splitDiffWidths(80)).toEqual({ left: 39, right: 40 })
		expect(rows[2]).toMatchObject({ kind: "split-line", left: { line: { oldNumber: 13 } }, right: { line: { newNumber: 21 } } })
		expect(rows[3]).toMatchObject({ kind: "split-line", left: null, right: { line: { newNumber: 22 } } })
	})

	test("keeps chrome offsets and a single body row for patches without hunks", () => {
		const stacked = buildStackedDiffFiles([change, file("Binary files differ")], "split", "none", 80)
		expect(stacked[1]).toMatchObject({
			headerLine: stacked[0]!.rows.length + 1,
			diffHeight: 1,
			rows: [{ kind: "file-separator" }, { kind: "file-header" }, { kind: "file-header-divider" }, { kind: "status" }],
		})
	})

	test("expands tabs at display column stops and wraps or clips graphemes", () => {
		expect(expandDiffTabs("界\t👩‍💻\tx")).toBe("界  👩‍💻  x")
		const text = "ab 界👩‍💻x"
		const render = ({ start, end, suffix }: { start: number; end: number; suffix: string }) => text.slice(start, end) + suffix
		const wrapped = sliceDiffText(text, 4, "word").map(render)
		expect(wrapped).toEqual(["ab ", "界👩‍💻", "x"])
		expect(sliceDiffText(text, 5, "none").map(render)).toEqual(["ab …"])
		expect(wrapped.every((part) => Bun.stringWidth(part) <= 4)).toBe(true)
	})

	test("selects the exact wrapped line and prefers the clicked split side", () => {
		const stacked = buildStackedDiffFiles([file("@@ -5 +8 @@\n-界界界界界界\n+hello world")], "split", "word", 18)
		const anchors = getStackedDiffCommentAnchors(stacked)
		const [left, right] = anchors
		expect(left!.endRenderLine).toBeGreaterThan(left!.renderLine)
		expect(diffAnchorAtRenderLine(anchors, right!.endRenderLine, "RIGHT")).toBe(right!)
		expect(diffAnchorAtRenderLine(anchors, left!.endRenderLine, "LEFT")).toBe(left!)
		expect(diffAnchorAtRenderLine(anchors, stacked[0]!.diffStartLine, null)).toBeNull()
	})

	test("windows both ends and accounts for overscan", () => {
		expect(diffViewport(100, 0, 10)).toEqual({ start: 0, end: 25 })
		expect(diffViewport(100, 50.9, 10)).toEqual({ start: 35, end: 75 })
		expect(diffViewport(100, 90, 10)).toEqual({ start: 75, end: 100 })
		expect(diffViewport(10, 100, 10)).toEqual({ start: 10, end: 10 })
	})

	test("detects file statuses, jumps across hunks, and formats copied lines cleanly", () => {
		expect(diffFileStatus(file("--- /dev/null\n+++ b/new.ts\n@@ -0,0 +1 @@\n+x"))).toBe("A")
		expect(diffFileStatus(file("--- a/old.ts\n+++ /dev/null\n@@ -1 +0,0 @@\n-x"))).toBe("D")
		expect(diffFileStatus(file("rename from a.ts\nrename to b.ts\n@@ -1 +1 @@\n x"))).toBe("R")
		expect(diffFileStatus(change)).toBe("M")

		const stacked = buildStackedDiffFiles([file("@@ -1,1 +1,1 @@\n-a\n+b\n@@ -10,1 +10,1 @@\n-c\n+d"), file("@@ -1,1 +1,1 @@\n+e")], "unified", "none", 80)
		const anchors = getStackedDiffCommentAnchors(stacked)
		const firstHunk = adjacentDiffHunkTarget(stacked, anchors, null, 1)
		const secondHunk = adjacentDiffHunkTarget(stacked, anchors, firstHunk!.anchor, 1)
		const thirdHunk = adjacentDiffHunkTarget(stacked, anchors, secondHunk!.anchor, 1)
		expect(firstHunk?.anchor.text).toBe("a")
		expect(secondHunk?.anchor.text).toBe("c")
		expect(thirdHunk?.anchor.text).toBe("e")
		expect(adjacentDiffHunkTarget(stacked, anchors, thirdHunk!.anchor, 1)).toBeNull()
		expect(adjacentDiffHunkTarget(stacked, anchors, thirdHunk!.anchor, -1)?.anchor.text).toBe("c")

		expect(formatDiffSelectionForCopy(anchors[0]!, [])).toEqual({ text: "a", lineCount: 1 })
		expect(formatDiffSelectionForCopy(anchors[0]!, anchors.slice(0, 2))).toEqual({ text: "a\nb", lineCount: 2 })
	})
})

describe("diff highlighting", () => {
	test("maps common file extensions and special filenames", () => {
		expect(["a/Dockerfile.dev", "GNUmakefile", "a/.zshrc", "a/run.ksh", "test.mts", "package.jsonc", "go", "a.unknown"].map(diffLanguage)).toEqual([
			"dockerfile",
			"make",
			"bash",
			"bash",
			"typescript",
			"jsonc",
			undefined,
			undefined,
		])
	})

	test("emphasizes matched changes with bounded comparison", () => {
		expect(wordDiff("const value = 12;", "const value = 34;")).toEqual([[{ start: 14, end: 16 }], [{ start: 14, end: 16 }]])
		expect(wordDiff("completely different", "another proposition")).toEqual([[], []])
		expect(wordDiff("x".repeat(501), "x".repeat(500) + "y")).toEqual([[], []])
		expect(wordDiff("!".repeat(200), "!".repeat(199) + "?")).toEqual([[], []])
	})

	test.each([
		["tokyo-night", "#BB9AF7", "#7AA2F7", "#9ECE6A", "#51597D"],
		["catppuccin", "#CBA6F7", "#89B4FA", "#A6E3A1", "#9399B2"],
		["rose-pine", "#31748F", "#EBBCBA", "#F6C177", "#6E6A86"],
		["gruvbox", "#FE8019", "#FABD2F", "#B8BB26", "#928374"],
		["nord", "#81A1C1", "#88C0D0", "#A3BE8C", "#616E88"],
		["dracula", "#FF79C6", "#50FA7B", "#F1FA8C", "#6272A4"],
		["kanagawa", "#957FB8", "#7E9CD8", "#98BB6C", "#727169"],
		["one-dark", "#C678DD", "#61AFEF", "#98C379", "#7F848E"],
		["everforest", "#E67E80", "#A7C080", "#DBBC7F", "#859289"],
	] as const)("uses official %s keyword, function, string, and comment colors", async (id, keyword, functionName, string, comment) => {
		const lines = ["function greet() {", '  return "hello" // comment', "}"]
		const patch = file("@@ -0,0 +1,3 @@\n+" + lines.join("\n+"))
		const syntax = await highlightDiffFile(patch, colors, id, 0)
		const fgAt = (line: number, token: string) => {
			const offset = lines[line]!.indexOf(token)
			return syntax.new.get(line)?.find(({ start, end }) => start <= offset && end > offset)?.fg
		}
		expect([fgAt(0, "function"), fgAt(0, "greet"), fgAt(1, "hello"), fgAt(1, "comment")]).toEqual([keyword, functionName, string, comment])
	})

	test("keeps old and new multiline grammar states separate and reloads the system palette", async () => {
		const patch = file("@@ -1,2 +1,2 @@\n-/* old\n+const value = 1\n close */")
		const systemPalette = { ...colors, accent: "#345678" }
		const first = await highlightDiffFile(patch, systemPalette, "system", 1)
		const second = await highlightDiffFile(patch, { ...systemPalette, accent: "#987654" }, "system", 2)
		expect(first.old.get(2)?.[0]).toMatchObject({ fg: systemPalette.muted, italic: true })
		expect(first.new.get(2)?.[0]?.italic).toBe(false)
		expect(first.new.get(1)?.[0]).toMatchObject({ fg: "#345678", bold: true })
		expect(second.new.get(1)?.[0]?.fg).toBe("#987654")
		expect(await highlightDiffFile(file(patch.patch, "unknown"), colors, "tokyo-night", 0)).toEqual({ old: new Map(), new: new Map() })
	})

	test("layers syntax on word backgrounds across a wrapped slice", () => {
		expect(
			mergeAndSliceSpans("abcde", { start: 1, end: 4, suffix: "…" }, [{ start: 0, end: 3, fg: "syntax", bold: true }], [{ start: 2, end: 4 }], "base", "changed", "muted"),
		).toMatchObject([
			{ text: "b", fg: "syntax", bold: true, bg: "base" },
			{ text: "c", fg: "syntax", bold: true, bg: "changed" },
			{ text: "d", bg: "changed" },
			{ text: "…", fg: "muted", bg: "base" },
		])
	})

	test("resolves valid hex backgrounds for system transparent palettes and highlights python calls and comment prefixes", async () => {
		const system = themeDefinitions.find((theme) => theme.id === "system")!
		const surface = surfaceBackground(system.colors)
		expect(isHexColor(surface)).toBe(true)
		expect(isHexColor(mixHex("transparent", system.colors.accent, 0.1))).toBe(true)
		expect(isHexColor(mixHex(surface, system.colors.separator, 0.08))).toBe(true)

		const python = file('@@ -1,2 +1,2 @@\n # comment\n-snapshot = pipeline.execute()\n+snapshot = pipeline.execute("ok")', "python")
		const syntax = await highlightDiffFile(python, system.colors, "system", 0)
		expect(syntax.new.get(0)?.find((span) => python.patch.includes("#") && span.start <= 1 && span.end >= 2)).toMatchObject({ fg: system.colors.muted, italic: true })
		const lineText = 'snapshot = pipeline.execute("ok")'
		const callOffset = lineText.indexOf("execute")
		expect(syntax.new.get(2)?.find((span) => span.start <= callOffset && span.end > callOffset)).toMatchObject({ fg: system.colors.status.passing })
		expect(getCachedDiffSyntax(python, "system", 0)).toBe(syntax)
	})
})
