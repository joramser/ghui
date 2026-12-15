import { TextAttributes } from "@opentui/core"
import { colors, ensureContrast, getActiveThemeId, isHexColor, lineNumberTextColor, mixHex, relativeLuminance, surfaceBackground } from "../../../preferences/colors.js"
import type { StackedDiffCommentAnchor } from "./diff.js"
import { diffGutterWidth, splitDiffWidths, type DiffBodyRow, type DiffCell } from "./diffModel.js"
import { mergeAndSliceSpans, type DiffSyntax } from "./syntaxHighlight.js"

export const diffAnchorStyleKey = ({ fileIndex, side, line }: StackedDiffCommentAnchor) => `${fileIndex}:${side}:${line}`

interface DiffRowStyle {
	readonly selected: string | null
	readonly range: ReadonlySet<string>
	readonly threads: ReadonlySet<string>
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
	fileIndex,
	syntax,
	style,
}: {
	cell: DiffCell | null
	width: number
	digits: number
	side: "unified" | "old" | "new"
	fileIndex: number
	syntax: DiffSyntax | null
	style: DiffRowStyle
}) => {
	if (width === 0) return null
	const surfaceBg = surfaceBackground()
	if (!cell) return <box width={width} height={1} flexShrink={0} backgroundColor={mixHex(surfaceBg, colors.text, relativeLuminance(surfaceBg) > 0.45 ? 0.11 : 0.06)} />
	const { line, slice } = cell
	const { kind } = line
	const deletion = kind === "deletion"
	const addition = kind === "addition"
	const key = `${fileIndex}:${deletion ? "LEFT" : "RIGHT"}:${line.newNumber ?? line.oldNumber}`
	const selected = style.selected === key
	const inRange = style.range.has(key)
	const thread = style.threads.has(key)
	const baseGutter = deletion ? colors.diff.removedLineNumberBg : addition ? colors.diff.addedLineNumberBg : colors.diff.lineNumberBg
	const baseBg = deletion ? colors.diff.removedBg : addition ? colors.diff.addedBg : colors.diff.contextBg
	const solidBg = isHexColor(baseBg) ? baseBg : surfaceBg
	const accent = deletion ? colors.status.failing : addition ? colors.status.passing : colors.accent
	const gutterBg = selected || inRange ? mixHex(baseGutter, accent, selected ? 0.34 : 0.22) : thread ? mixHex(baseGutter, colors.status.pending, 0.26) : baseGutter
	const contentBg = selected || inRange ? mixHex(solidBg, accent, selected ? 0.16 : 0.09) : baseBg
	const wordBg = mixHex(selected || inRange ? contentBg : solidBg, accent, getActiveThemeId() === "system" ? 0.16 : 0.24)
	const tokens = (deletion || side === "old" ? syntax?.old : syntax?.new)?.get(line.id) ?? []
	const fullGutter = diffLineGutter(cell, digits, side, thread && !cell.continuation ? "•" : " ")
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
	const markerFg = thread && !cell.continuation ? colors.status.pending : lineNumberFg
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
				{spans.map((span, index) => (
					<span
						key={index}
						fg={ensureContrast(span.fg ?? colors.text, isHexColor(span.bg) ? span.bg : surfaceBg, 4.5)}
						bg={span.bg}
						attributes={(span.italic ? TextAttributes.ITALIC : 0) | (span.bold ? TextAttributes.BOLD : 0)}
					>
						{span.text}
					</span>
				))}
			</text>
		</box>
	)
}

export const DiffRowView = ({
	row,
	width,
	digits,
	fileIndex,
	syntax,
	style,
}: {
	row: DiffBodyRow
	width: number
	digits: number
	fileIndex: number
	syntax: DiffSyntax | null
	style: DiffRowStyle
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
					<span fg={ensureContrast(colors.muted, hunkBg, 4.5)} bg={hunkBg}>
						{row.context}
					</span>
				</text>
			</box>
		)
	}
	if (row.kind === "status") {
		return <text width={width} height={1} flexShrink={0} wrapMode="none" truncate fg={colors.muted}>{` ${row.text}`}</text>
	}
	const cellProps = { digits, fileIndex, syntax, style }
	if (row.kind === "unified-line") return <DiffLineCell {...cellProps} cell={row.cell} width={width} side="unified" />
	const { left, right } = splitDiffWidths(width)
	return (
		<box width={width} height={1} flexShrink={0} flexDirection="row">
			<DiffLineCell {...cellProps} cell={row.left} width={left} side="old" />
			<text width={1} height={1} flexShrink={0} fg={colors.separator}>
				│
			</text>
			<DiffLineCell {...cellProps} cell={row.right} width={right} side="new" />
		</box>
	)
}

export type { DiffRowStyle }
