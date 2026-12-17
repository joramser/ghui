import type { MouseEvent } from "@opentui/core"
import { type ReactNode, useEffect, useMemo, useState } from "react"
import { colors, rowHoverBackground } from "../../../preferences/colors.js"
import { type DiffFilePatch, diffFileStats, diffFileStatus } from "./diff.js"
import { diffFileStatsText, type DiffFileStats } from "../diffStatistics.js"
import type { ChangedFileSearchResult } from "./fileSearch.js"
import { diffFileStatusColor, fileIconForPath, folderIcon } from "./fileIcons.js"
import { createDiffFileTree, flattenDiffFileTree } from "./fileTree.js"
import { Divider, fitCell, HintRow, MatchedCell, PaddedRow, PlainLine, TextLine } from "../../../ui/primitives.js"
import { useHoverState } from "../../../ui/SelectableRow.js"

export interface DiffFilePanelBundle {
	readonly visible: boolean
	readonly width: number
	readonly diffPaneWidth: number
	readonly files: readonly DiffFilePatch[]
	readonly currentFileIndex: number
	readonly pickerActive: boolean
	readonly pickerQuery: string
	readonly pickerSelectedIndex: number
	readonly pickerResults: readonly ChangedFileSearchResult[]
	readonly onSelectFile: (index: number) => void
}

interface DiffFilePanelProps {
	readonly files: readonly DiffFilePatch[]
	readonly currentFileIndex: number
	readonly width: number
	readonly height: number
	readonly pickerActive: boolean
	readonly pickerQuery: string
	readonly pickerSelectedIndex: number
	readonly pickerResults: readonly ChangedFileSearchResult[]
	readonly onSelectFile: (index: number) => void
}

// Row indices (within the panel's own box) where the panel paints a
// horizontal divider. Exported so the parent surface can junction the
// vertical rail (`┤`) at those rows.
export const diffFilePanelDividerRows = (pickerActive: boolean): readonly number[] => (pickerActive ? [1, 3] : [1])

// Path truncation that preserves the basename and as many trailing segments
// as fit. `fitCell` head-truncates, which is wrong for paths — we'd see
// "packages/opencode/src…" and lose the actual filename. Instead, walk
// slash boundaries from the front and prepend "…/" once we find a tail
// short enough. As a last resort we head-trim the basename itself.
const truncatePath = (path: string, width: number): string => {
	if (width <= 0) return ""
	if (path.length <= width) return path
	const segments = path.split("/")
	for (let start = 1; start < segments.length; start++) {
		const tail = segments.slice(start).join("/")
		const candidate = `…/${tail}`
		if (candidate.length <= width) return candidate
	}
	const basename = segments[segments.length - 1] ?? path
	if (basename.length + 1 <= width) return `…${basename}`
	return `…${basename.slice(basename.length - (width - 1))}`
}

const CompactFileStats = ({ stats, width, selected }: { stats: DiffFileStats; width: number; selected: boolean }) => {
	const text = diffFileStatsText(stats) || "0"
	if (text.length > width || (stats.additions === 0 && stats.deletions === 0)) {
		return <span fg={selected ? colors.selectedText : colors.muted}>{fitCell(text, width, "right")}</span>
	}
	const pad = " ".repeat(Math.max(0, width - text.length))
	return (
		<>
			{pad ? <span>{pad}</span> : null}
			{stats.additions > 0 ? <span fg={colors.status.passing}>{`+${stats.additions}`}</span> : null}
			{stats.additions > 0 && stats.deletions > 0 ? <span> </span> : null}
			{stats.deletions > 0 ? <span fg={colors.status.failing}>{`-${stats.deletions}`}</span> : null}
		</>
	)
}

const PanelRowBox = ({
	innerWidth,
	selected,
	hovered,
	fg,
	onClick,
	onHoverChange,
	children,
}: {
	innerWidth: number
	selected: boolean
	hovered: boolean
	fg: string
	onClick: () => void
	onHoverChange: (next: boolean) => void
	children: ReactNode
}) => {
	const bg = selected ? colors.selectedBg : hovered ? rowHoverBackground() : undefined
	const handleMouseDown = function (this: unknown, event: MouseEvent) {
		if (event.button !== 0) return
		onClick()
	}
	return (
		<box
			flexDirection="row"
			height={1}
			paddingLeft={1}
			paddingRight={1}
			onMouseDown={handleMouseDown}
			onMouseOver={() => onHoverChange(true)}
			onMouseOut={() => onHoverChange(false)}
			backgroundColor={bg ?? colors.background}
		>
			<TextLine width={innerWidth} bg={bg} fg={fg}>
				{children}
			</TextLine>
		</box>
	)
}

// Docked left-rail file tree for the diff full-view. Renders in two modes:
//
//   1. Passive — picker inactive. Shows a compact directory tree with
//      filetype icons, highlights the file the diff is currently scrolled
//      to, and lets clicks toggle folders or jump to files. Supports
//      independent mouse-wheel scrolling and hover feedback.
//   2. Picker — picker active (changedFilesModalActive). Shows the query
//      at the top, the flat fuzzy-scored result set with filetype icons,
//      and tracks the picker's own selection cursor.
export const DiffFilePanel = ({ files, currentFileIndex, width, height, pickerActive, pickerQuery, pickerSelectedIndex, pickerResults, onSelectFile }: DiffFilePanelProps) => {
	const [collapsedDirs, setCollapsedDirs] = useState<ReadonlySet<string>>(() => new Set())
	const [manualScrollStart, setManualScrollStart] = useState<number | null>(null)
	const { isHovered, onHoverChange } = useHoverState<string>()

	const fileTree = useMemo(() => createDiffFileTree(files), [files])

	useEffect(() => {
		setCollapsedDirs(new Set())
		setManualScrollStart(null)
	}, [files])

	useEffect(() => {
		setManualScrollStart(null)
	}, [currentFileIndex, pickerActive, pickerSelectedIndex, pickerQuery])

	useEffect(() => {
		if (pickerActive) return
		const ancestors = fileTree.ancestorsByFileIndex.get(currentFileIndex)
		if (!ancestors || ancestors.length === 0) return
		setCollapsedDirs((current) => {
			if (!ancestors.some((path) => current.has(path))) return current
			const next = new Set(current)
			for (const path of ancestors) next.delete(path)
			return next
		})
	}, [fileTree, currentFileIndex, pickerActive])

	const toggleDir = (path: string) => {
		setCollapsedDirs((current) => {
			const next = new Set(current)
			if (next.has(path)) next.delete(path)
			else next.add(path)
			return next
		})
	}

	const innerWidth = Math.max(8, width - 2)
	// Rows used by chrome: title + divider, optional query + divider, hint row.
	const chromeRows = (pickerActive ? 4 : 2) + 1
	const visibleRows = Math.max(1, height - chromeRows)
	const totalCount = files.length
	const title = pickerActive ? `Files ${pickerResults.length}/${totalCount}` : `Files ${totalCount}`

	const treeRows = useMemo(() => (pickerActive ? [] : flattenDiffFileTree(fileTree, collapsedDirs)), [fileTree, collapsedDirs, pickerActive])

	const rowCount = pickerActive ? pickerResults.length : treeRows.length
	const maxScrollStart = Math.max(0, rowCount - visibleRows)
	const rawSelected = pickerActive ? pickerSelectedIndex : treeRows.findIndex((row) => row.kind === "file" && row.index === currentFileIndex)
	const selectedRow = rowCount === 0 ? 0 : Math.max(0, Math.min(rawSelected < 0 ? 0 : rawSelected, rowCount - 1))
	const autoScrollStart = Math.min(maxScrollStart, Math.max(0, selectedRow - Math.floor(visibleRows / 2)))
	const scrollStart = manualScrollStart === null ? autoScrollStart : Math.max(0, Math.min(maxScrollStart, manualScrollStart))
	const visiblePickerSlice = pickerActive ? pickerResults.slice(scrollStart, scrollStart + visibleRows) : []
	const visibleTreeSlice = pickerActive ? [] : treeRows.slice(scrollStart, scrollStart + visibleRows)
	const renderedCount = rowCount === 0 ? 1 : pickerActive ? visiblePickerSlice.length : visibleTreeSlice.length
	const blankRows = Math.max(0, visibleRows - renderedCount)

	const handlePanelMouseScroll = function (this: unknown, event: MouseEvent) {
		if (maxScrollStart <= 0) return
		const direction = event.scroll?.direction
		if (direction !== "up" && direction !== "down") return
		const step = Math.max(3, event.scroll?.delta ?? 3)
		const delta = direction === "up" ? -step : step
		setManualScrollStart((current) => Math.max(0, Math.min(maxScrollStart, (current ?? autoScrollStart) + delta)))
		event.preventDefault()
		event.stopPropagation()
	}

	const hintItems = pickerActive
		? [
				{ key: "↑↓", label: "move" },
				{ key: "↵", label: "open" },
				{ key: "⎋", label: "back" },
			]
		: [
				{ key: "[]", label: "file" },
				{ key: "f", label: "filter" },
				{ key: "⇧F", label: "hide" },
			]

	return (
		<box width={width} height={height} flexDirection="column" backgroundColor={colors.background} onMouseScroll={handlePanelMouseScroll}>
			<PaddedRow>
				<PlainLine text={fitCell(title, innerWidth)} fg={colors.muted} />
			</PaddedRow>
			<Divider width={width} />
			{pickerActive ? (
				<>
					<PaddedRow>
						<TextLine width={innerWidth}>
							<span fg={colors.muted}>/ </span>
							<span fg={colors.text}>{fitCell(pickerQuery, Math.max(1, innerWidth - 2))}</span>
						</TextLine>
					</PaddedRow>
					<Divider width={width} />
				</>
			) : null}
			{rowCount === 0 ? (
				<PaddedRow>
					<PlainLine text={fitCell(pickerActive && pickerQuery.length > 0 ? "No matching files" : "No files", innerWidth)} fg={colors.muted} />
				</PaddedRow>
			) : pickerActive ? (
				visiblePickerSlice.map((entry) => {
					const rowKey = `picker:${entry.index}:${entry.file.name}`
					const stats = diffFileStats(entry.file)
					const statsText = diffFileStatsText(stats) || "0"
					const statsWidth = Math.min(10, Math.max(3, statsText.length))
					const icon = fileIconForPath(entry.file.name)
					const nameWidth = Math.max(1, innerWidth - 2 - statsWidth - 1)
					const isSelected = entry.index === pickerResults[selectedRow]?.index
					const truncated = truncatePath(entry.file.name, nameWidth)
					// MatchedCell indices reference positions in the *original* string; if we
					// head-truncated, those indices no longer line up, so drop the highlight.
					const showMatches = Boolean(entry.matchIndexes && truncated === entry.file.name)
					return (
						<PanelRowBox
							key={rowKey}
							innerWidth={innerWidth}
							selected={isSelected}
							hovered={isHovered(rowKey)}
							fg={isSelected ? colors.selectedText : colors.text}
							onClick={() => onSelectFile(entry.index)}
							onHoverChange={onHoverChange(rowKey)}
						>
							<span fg={icon.color}>{`${icon.glyph} `}</span>
							{showMatches ? (
								<MatchedCell text={truncated} width={nameWidth} query={pickerQuery} matchIndexes={entry.matchIndexes ?? []} />
							) : (
								<span fg={isSelected ? colors.selectedText : colors.text}>{fitCell(truncated, nameWidth)}</span>
							)}
							<span> </span>
							<CompactFileStats stats={stats} width={statsWidth} selected={isSelected} />
						</PanelRowBox>
					)
				})
			) : (
				visibleTreeSlice.map((row) => {
					const indent = " ".repeat(row.depth)
					if (row.kind === "dir") {
						const rowKey = `dir:${row.path}`
						const hovered = isHovered(rowKey)
						const folder = folderIcon(row.collapsed)
						const chevron = row.collapsed ? "▸" : "▾"
						const countSuffix = row.collapsed ? ` ${row.fileCount}` : ""
						const labelWidth = Math.max(1, innerWidth - indent.length - 3 - countSuffix.length)
						const label = truncatePath(row.label, labelWidth)
						const fg = hovered ? colors.text : colors.muted
						return (
							<PanelRowBox
								key={rowKey}
								innerWidth={innerWidth}
								selected={false}
								hovered={hovered}
								fg={fg}
								onClick={() => toggleDir(row.path)}
								onHoverChange={onHoverChange(rowKey)}
							>
								<span>{indent}</span>
								<span fg={fg}>{chevron}</span>
								<span fg={folder.color}>{`${folder.glyph} `}</span>
								<span fg={fg}>{fitCell(label, labelWidth)}</span>
								{countSuffix ? <span fg={colors.separator}>{countSuffix}</span> : null}
							</PanelRowBox>
						)
					}

					const rowKey = `file:${row.index}:${row.file.name}`
					const status = diffFileStatus(row.file)
					const showStatus = status !== "M"
					const stats = diffFileStats(row.file)
					const statsText = diffFileStatsText(stats) || "0"
					const statsWidth = Math.min(10, Math.max(3, statsText.length))
					const icon = fileIconForPath(row.file.name)
					const statusWidth = showStatus ? 2 : 0
					const nameWidth = Math.max(1, innerWidth - indent.length - 2 - statusWidth - statsWidth - 1)
					const isSelected = row.index === currentFileIndex
					return (
						<PanelRowBox
							key={rowKey}
							innerWidth={innerWidth}
							selected={isSelected}
							hovered={isHovered(rowKey)}
							fg={isSelected ? colors.selectedText : colors.text}
							onClick={() => onSelectFile(row.index)}
							onHoverChange={onHoverChange(rowKey)}
						>
							<span>{indent}</span>
							<span fg={icon.color}>{`${icon.glyph} `}</span>
							<span fg={isSelected ? colors.selectedText : colors.text}>{fitCell(row.label, nameWidth)}</span>
							{showStatus ? <span fg={diffFileStatusColor(status)}>{` ${status}`}</span> : null}
							<span> </span>
							<CompactFileStats stats={stats} width={statsWidth} selected={isSelected} />
						</PanelRowBox>
					)
				})
			)}
			{blankRows > 0
				? Array.from({ length: blankRows }, (_, index) => (
						<PaddedRow key={`diff-file-panel-blank-${index}`}>
							<PlainLine text={fitCell("", innerWidth)} />
						</PaddedRow>
					))
				: null}
			<box width={width} flexDirection="row" paddingLeft={1} paddingRight={1}>
				<HintRow items={hintItems} />
			</box>
		</box>
	)
}
