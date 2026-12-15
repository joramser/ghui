import type { DiffCommentAnchor, DiffCommentKind, DiffFilePatch, DiffView, DiffWrapMode } from "./diff.js"
import type { DiffCommentSide } from "../model/domain.js"
import { wordDiff, type TextRange } from "./wordDiff.js"

export const hunkHeaderPattern = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(.*)$/

export interface DiffLine {
	readonly raw: string
	readonly text: string
	readonly kind: DiffCommentKind
	readonly oldNumber: number | null
	readonly newNumber: number | null
	readonly id: number
	changes: readonly TextRange[]
}

export interface DiffHunk {
	readonly header: string
	readonly context: string
	readonly lines: DiffLine[]
}

export interface DiffSlice extends TextRange {
	readonly suffix: string
}

export interface DiffCell {
	readonly line: DiffLine
	readonly slice: DiffSlice
	readonly continuation: boolean
}

export type DiffBodyRow =
	| { readonly kind: "hunk-header"; readonly header: string; readonly context: string }
	| { readonly kind: "status"; readonly text: string }
	| { readonly kind: "unified-line"; readonly cell: DiffCell }
	| { readonly kind: "split-line"; readonly left: DiffCell | null; readonly right: DiffCell | null }

export type DiffRow = DiffBodyRow | { readonly kind: "file-separator" | "file-header" | "file-header-divider" }

const graphemes = new Intl.Segmenter()
const displaySegments = (text: string) => graphemes.segment(text)

export const expandDiffTabs = (text: string) => {
	if (!text.includes("\t")) return text
	let column = 0
	return text
		.split("\t")
		.map((part, index) => {
			const padding = index === 0 ? 0 : 4 - (column % 4)
			column += padding + Bun.stringWidth(part)
			return " ".repeat(padding) + part
		})
		.join("")
}

export const sliceDiffText = (text: string, width: number, mode: DiffWrapMode): DiffSlice[] => {
	if (width <= 0) return [{ start: 0, end: 0, suffix: "" }]
	if (Bun.stringWidth(text) <= width) return [{ start: 0, end: text.length, suffix: "" }]
	if (mode === "none") {
		let columns = 0
		let end = 0
		for (const { index, segment } of displaySegments(text)) {
			columns += Bun.stringWidth(segment)
			if (columns >= width) break
			end = index + segment.length
		}
		return [{ start: 0, end, suffix: "…" }]
	}

	const slices: DiffSlice[] = []
	const segments = Array.from(displaySegments(text), ({ index, segment }) => ({
		index,
		end: index + segment.length,
		width: Bun.stringWidth(segment),
		space: /^\s+$/.test(segment),
	}))
	let start = 0
	while (start < segments.length) {
		let end = start
		let columns = 0
		let wordBreak = start
		while (end < segments.length && columns + segments[end]!.width <= width) {
			columns += segments[end]!.width
			if (segments[end]!.space) wordBreak = end + 1
			end++
		}
		if (end === start) {
			slices.push({ start: segments[start]!.index, end: segments[start]!.index, suffix: "…" })
			start++
			continue
		}
		if (end < segments.length && wordBreak > start && !segments[end]!.space) end = wordBreak
		slices.push({ start: segments[start]!.index, end: segments[end - 1]!.end, suffix: "" })
		start = end
	}
	return slices
}

const parsedFiles = new WeakMap<DiffFilePatch, readonly DiffHunk[]>()

const visitBlocks = (lines: readonly DiffLine[], context: (line: DiffLine) => void, change: (oldLines: DiffLine[], newLines: DiffLine[]) => void) => {
	let oldLines: DiffLine[] = []
	let newLines: DiffLine[] = []
	const flush = () => {
		if (oldLines.length || newLines.length) change(oldLines, newLines)
		oldLines = []
		newLines = []
	}
	for (const line of lines) {
		if (line.kind === "context") {
			flush()
			context(line)
		} else if (line.kind === "deletion") {
			oldLines.push(line)
		} else {
			newLines.push(line)
		}
	}
	flush()
}

export const parseDiffHunks = (file: DiffFilePatch) => {
	const cached = parsedFiles.get(file)
	if (cached) return cached
	const hunks: DiffHunk[] = []
	let hunk: DiffHunk | undefined
	let oldNumber = 0
	let newNumber = 0
	let id = 0
	for (const patchLine of file.patch.split("\n")) {
		const source = patchLine.replace(/\r$/, "")
		const match = source.match(hunkHeaderPattern)
		if (match) {
			const context = match[5]!
			hunk = { header: source.slice(0, source.length - context.length), context, lines: [] }
			hunks.push(hunk)
			oldNumber = Number(match[1])
			newNumber = Number(match[3])
			continue
		}
		const sign = source[0]
		if (!hunk || (sign !== " " && sign !== "+" && sign !== "-")) continue
		const raw = source.slice(1)
		hunk.lines.push({
			raw,
			text: expandDiffTabs(raw),
			kind: sign === "+" ? "addition" : sign === "-" ? "deletion" : "context",
			oldNumber: sign === "+" ? null : oldNumber++,
			newNumber: sign === "-" ? null : newNumber++,
			id: id++,
			changes: [],
		})
	}
	for (const { lines } of hunks) {
		visitBlocks(
			lines,
			() => {},
			(oldLines, newLines) => {
				for (let i = 0; i < Math.min(oldLines.length, newLines.length); i++) {
					const oldLine = oldLines[i]!
					const newLine = newLines[i]!
					const [oldChanges, newChanges] = wordDiff(oldLine.text, newLine.text)
					oldLine.changes = oldChanges
					newLine.changes = newChanges
				}
			},
		)
	}
	parsedFiles.set(file, hunks)
	return hunks
}

export const diffViewportWidth = (paneWidth: number, scrollbar: boolean) => Math.max(1, paneWidth - (scrollbar ? 1 : 0))

export const splitDiffWidths = (width: number) => {
	const left = Math.max(0, Math.floor((width - 1) / 2))
	return { left, right: Math.max(0, width - left - 1) }
}

export const diffGutterWidth = (width: number, digits: number, unified: boolean) => Math.min(Math.max(0, width - 1), (digits + 1) * (unified ? 2 : 1) + 3)

export const layoutDiffFile = (file: DiffFilePatch, view: DiffView, wrapMode: DiffWrapMode, width: number) => {
	const hunks = parseDiffHunks(file)
	let maxNumber = 1
	for (const { lines } of hunks) {
		for (const line of lines) maxNumber = Math.max(maxNumber, line.oldNumber ?? 0, line.newNumber ?? 0)
	}
	const digits = String(maxNumber).length
	const rows: DiffBodyRow[] = []
	const { left, right } = splitDiffWidths(width)
	const cells = (line: DiffLine | undefined, columns: number, unified: boolean): DiffCell[] =>
		line ? sliceDiffText(line.text, columns - diffGutterWidth(columns, digits, unified), wrapMode).map((slice, index) => ({ line, slice, continuation: index > 0 })) : []
	const appendUnified = (line: DiffLine) => {
		for (const cell of cells(line, width, true)) rows.push({ kind: "unified-line", cell })
	}
	const appendSplit = (oldLine?: DiffLine, newLine?: DiffLine) => {
		const leftCells = cells(oldLine, left, false)
		const rightCells = cells(newLine, right, false)
		for (let i = 0; i < Math.max(leftCells.length, rightCells.length); i++) {
			rows.push({ kind: "split-line", left: leftCells[i] ?? null, right: rightCells[i] ?? null })
		}
	}

	for (const { header, context, lines } of hunks) {
		rows.push({ kind: "hunk-header", header, context })
		if (view === "unified") {
			for (const line of lines) appendUnified(line)
		} else {
			visitBlocks(
				lines,
				(line) => appendSplit(line, line),
				(oldLines, newLines) => {
					for (let i = 0; i < Math.max(oldLines.length, newLines.length); i++) appendSplit(oldLines[i], newLines[i])
				},
			)
		}
	}
	if (!rows.length) rows.push({ kind: "status", text: "Binary file or no patch hunks" })
	return { digits, rows }
}

export const anchorsForDiffRows = (path: string, rows: readonly DiffRow[], offset = 0): readonly DiffCommentAnchor[] => {
	const anchors = new Map<number, Omit<DiffCommentAnchor, "endRenderLine"> & { endRenderLine: number }>()
	const collect = (cell: DiffCell | null, renderLine: number) => {
		if (!cell) return
		const { line } = cell
		const anchor = anchors.get(line.id)
		if (anchor) {
			anchor.endRenderLine = renderLine
			return
		}
		const side: DiffCommentSide = line.kind === "deletion" ? "LEFT" : "RIGHT"
		anchors.set(line.id, { path, line: (line.newNumber ?? line.oldNumber)!, side, kind: line.kind, text: line.raw, renderLine, endRenderLine: renderLine })
	}
	for (const [index, row] of rows.entries()) {
		const renderLine = offset + index
		if (row.kind === "unified-line") collect(row.cell, renderLine)
		if (row.kind === "split-line") {
			collect(row.left, renderLine)
			collect(row.right, renderLine)
		}
	}
	return [...anchors.values()]
}

export const diffViewport = (total: number, scrollTop: number, height: number) => {
	const top = Math.floor(scrollTop)
	const start = Math.max(0, Math.min(total, top - 15))
	const end = Math.max(start, Math.min(total, top + height + 15))
	return { start, end }
}
