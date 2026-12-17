import { TextAttributes } from "@opentui/core"
import { memo } from "react"
import { colors, ensureContrast, getActiveThemeId, isHexColor, lineNumberTextColor, mixHex, relativeLuminance, surfaceBackground } from "../../../preferences/colors.js"
import type { StackedDiffCommentAnchor } from "./diff.js"
import { diffGutterWidth, splitDiffWidths, type DiffBodyRow, type DiffCell } from "./diffModel.js"
import { mergeAndSliceSpans, type DiffSyntax } from "./syntaxHighlight.js"

export const diffAnchorStyleKey = ({ fileIndex, side, line }: StackedDiffCommentAnchor) => `${fileIndex}:${side}:${line}`

export interface DiffRowStyle {
	readonly selected: string | null
	readonly range: ReadonlySet<string>
	readonly threads: ReadonlySet<string>
}

const CELL_SELECTED = 1
const CELL_RANGE = 2
const CELL_THREAD = 4

export const diffCellStyleFlags = (cell: DiffCell | null, fileIndex: number, style: DiffRowStyle): number => {
	if (!cell) return 0
	const { line } = cell
	const key = `${fileIndex}:${line.kind === "deletion" ? "LEFT" : "RIGHT"}:${line.newNumber ?? line.oldNumber}`
	return (style.selected === key ? CELL_SELECTED : 0) | (style.range.has(key) ? CELL_RANGE : 0) | (style.threads.has(key) ? CELL_THREAD : 0)
}

export const diffLineGutter = (cell: DiffCell, digits: number, side: "unified" | "old" | "new", marker = " ") => {
	const { oldNumber, newNumber, kind } = cell.line
	const number = (value: number | null) => (cell.continuation ? "" : (value?.toString() ?? "")).padStart(digits)
	const numbers = side === "unified" ? `${number(oldNumber)} ${number(newNumber)}` : number(side === "old" ? oldNumber : newNumber)
	const sign = cell.continuation || kind === "context" ? " " : kind === "addition" ? "+" : "-"
	return `${marker}${numbers} ${sign} `
}

const DiffLineCell = ({
	cell,
	width,
	digits,
	side,
	syntax,
	flags,
}: {
	cell: DiffCell | null
	width: number
	digits: number
	side: "unified" | "old" | "new"
	syntax: DiffSyntax | null
	flags: number
}) => {
	if (width === 0) return null
	const surfaceBg = surfaceBackground()
	if (!cell) return <box width={width} height={1} flexShrink={0} backgroundColor={mixHex(surfaceBg, colors.text, relativeLuminance(surfaceBg) > 0.45 ? 0.11 : 0.06)} />
	const { line, slice } = cell
	const { kind } = line
	const deletion = kind === "deletion"
	const addition = kind === "addition"
	const selected = (flags & CELL_SELECTED) !== 0
	const inRange = (flags & CELL_RANGE) !== 0
	const thread = (flags & CELL_THREAD) !== 0
	const baseGutter = deletion ? colors.diff.removedLineNumberBg : addition ? colors.diff.addedLineNumberBg : colors.diff.lineNumberBg
	const baseBg = deletion ? colors.diff.removedBg : addition ? colors.diff.addedBg : colors.diff.contextBg
	const solidBg = isHexColor(baseBg) ? baseBg : surfaceBg
	const accent = deletion ? colors.status.failing : addition ? colors.status.passing : colors.accent
	const gutterBg = selected || inRange ? mixHex(baseGutter, accent, selected ? 0.34 : 0.22) : thread ? mixHex(baseGutter, colors.status.pending, 0.26) : baseGutter
	const contentBg = selected || inRange ? mixHex(solidBg, accent, selected ? 0.16 : 0.09) : baseBg
	const wordBg = mixHex(selected || inRange ? contentBg : solidBg, accent, getActiveThemeId() === "system" ? 0.16 : 0.24)
	const tokens = (deletion || side === "old" ? syntax?.old : syntax?.new)?.get(line.id) ?? []
	const showCursorBar = selected && (side !== "old" || deletion)
	const showRangeBar = !showCursorBar && inRange && (side !== "old" || deletion)
	const marker = showCursorBar ? "▎" : showRangeBar ? "▏" : thread && !cell.continuation ? "•" : " "
	const fullGutter = diffLineGutter(cell, digits, side, marker)
	const gutterWidth = diffGutterWidth(width, digits, side === "unified")
	const gutter = gutterWidth > 0 ? fullGutter.slice(-gutterWidth) : ""
	const clippedStart = fullGutter.length - gutter.length
	const lineNumberFg = lineNumberTextColor(gutterBg, colors.text)
	const gutterMarker = clippedStart === 0 && gutter.length > 0 ? gutter[0]! : ""
	const gutterBodyStart = gutterMarker ? 1 : 0
	const gutterTailLength = Math.min(2, gutter.length - gutterBodyStart)
	const gutterNumbers = gutter.slice(gutterBodyStart, gutter.length - gutterTailLength)
	const gutterSign = gutterTailLength === 2 ? gutter[gutter.length - 2]! : ""
	const gutterPad = gutterTailLength >= 1 ? gutter[gutter.length - 1]! : ""
	const signFg = !cell.continuation && addition ? colors.status.passing : !cell.continuation && deletion ? colors.status.failing : lineNumberFg
	const markerFg = showCursorBar || showRangeBar ? accent : thread && !cell.continuation ? colors.status.pending : lineNumberFg
	const spans = mergeAndSliceSpans(line.text, slice, tokens, line.changes, contentBg, wordBg, colors.muted)

	return (
		<box height={1} width={width} flexShrink={0} backgroundColor={contentBg}>
			<text width={width} height={1} wrapMode="none" truncate>
				{gutterMarker ? (
					<span fg={ensureContrast(markerFg, gutterBg, 4.5)} bg={gutterBg}>
						{gutterMarker}
					</span>
				) : null}
				{gutterNumbers ? (
					<span fg={lineNumberFg} bg={gutterBg}>
						{gutterNumbers}
					</span>
				) : null}
				{gutterSign ? (
					<span fg={ensureContrast(signFg, gutterBg, 4.5)} bg={gutterBg}>
						{gutterSign}
					</span>
				) : null}
				{gutterPad ? <span bg={contentBg}>{gutterPad}</span> : null}
				{spans.map((span, index) => {
					const minContrast = span.italic || span.muted ? 3.2 : 4.5
					return (
						<span
							key={index}
							fg={ensureContrast(span.fg ?? colors.text, isHexColor(span.bg) ? span.bg : surfaceBg, minContrast)}
							bg={span.bg}
							attributes={(span.italic ? TextAttributes.ITALIC : 0) | (span.bold ? TextAttributes.BOLD : 0)}
						>
							{span.text}
						</span>
					)
				})}
			</text>
		</box>
	)
}

export const DiffRowView = memo(
	({
		row,
		width,
		digits,
		syntax,
		leftFlags,
		rightFlags,
	}: {
		row: DiffBodyRow
		width: number
		digits: number
		syntax: DiffSyntax | null
		// Included so React.memo invalidates when module-level theme colors change.
		themeKey: string
		leftFlags: number
		rightFlags: number
	}) => {
		if (row.kind === "hunk-header") {
			const surfaceBg = surfaceBackground()
			const hunkBg = mixHex(surfaceBg, colors.accent, relativeLuminance(surfaceBg) > 0.45 ? 0.16 : 0.1)
			return (
				<box width={width} height={1} flexShrink={0} backgroundColor={hunkBg}>
					<text width={width} height={1} wrapMode="none" truncate>
						<span fg={ensureContrast(colors.accent, hunkBg, 4.5)} bg={hunkBg}>
							{" "}
							{row.header}
						</span>
						<span fg={ensureContrast(colors.muted, hunkBg, 3.5)} bg={hunkBg}>
							{row.context}
						</span>
					</text>
				</box>
			)
		}
		if (row.kind === "status") {
			return <text width={width} height={1} flexShrink={0} wrapMode="none" truncate fg={colors.muted}>{` ${row.text}`}</text>
		}
		if (row.kind === "unified-line") return <DiffLineCell cell={row.cell} width={width} digits={digits} side="unified" syntax={syntax} flags={leftFlags} />
		const { left, right } = splitDiffWidths(width)
		return (
			<box width={width} height={1} flexShrink={0} flexDirection="row">
				<DiffLineCell cell={row.left} width={left} digits={digits} side="old" syntax={syntax} flags={leftFlags} />
				<text width={1} height={1} flexShrink={0} fg={colors.separator}>
					│
				</text>
				<DiffLineCell cell={row.right} width={right} digits={digits} side="new" syntax={syntax} flags={rightFlags} />
			</box>
		)
	},
)
