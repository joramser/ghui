import type { MouseEvent } from "@opentui/core"
import { useEffect, useMemo, useState } from "react"
import { colors } from "../../../preferences/colors.js"
import { type DiffFilePatch, diffFileStats } from "./diff.js"
import { diffFileStatsText, type DiffFileStats } from "../diffStatistics.js"
import type { ChangedFileSearchResult } from "./fileSearch.js"
import { fileIconForPath, folderIcon } from "./fileIcons.js"
import { ancestorDirPathsForFile, buildDiffFileTree } from "./fileTree.js"
import { Divider, fitCell, HintRow, MatchedCell, PaddedRow, PlainLine, TextLine } from "../../../ui/primitives.js"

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

// Docked left-rail file tree for the diff full-view. Renders in two modes:
//
//   1. Passive — picker inactive. Shows a compact directory tree with
//      filetype icons, highlights the file the diff is currently scrolled
//      to, and lets clicks toggle folders or jump to files.
//   2. Picker — picker active (changedFilesModalActive). Shows the query
//      at the top, the flat fuzzy-scored result set with filetype icons,
//      and tracks the picker's own selection cursor.
export const DiffFilePanel = ({ files, currentFileIndex, width, height, pickerActive, pickerQuery, pickerSelectedIndex, pickerResults, onSelectFile }: DiffFilePanelProps) => {
	const [collapsedDirs, setCollapsedDirs] = useState<ReadonlySet<string>>(() => new Set())

	useEffect(() => {
		setCollapsedDirs(new Set())
	}, [files])

	useEffect(() => {
		if (pickerActive) return
		const ancestors = ancestorDirPathsForFile(files, currentFileIndex)
		if (ancestors.length === 0) return
		setCollapsedDirs((current) => {
			if (!ancestors.some((path) => current.has(path))) return current
			const next = new Set(current)
			for (const path of ancestors) next.delete(path)
			return next
		})
	}, [files, currentFileIndex, pickerActive])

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

	const treeRows = useMemo(() => (pickerActive ? [] : buildDiffFileTree(files, collapsedDirs)), [files, collapsedDirs, pickerActive])

	const rowCount = pickerActive ? pickerResults.length : treeRows.length
	const rawSelected = pickerActive ? pickerSelectedIndex : treeRows.findIndex((row) => row.kind === "file" && row.index === currentFileIndex)
	const selectedRow = rowCount === 0 ? 0 : Math.max(0, Math.min(rawSelected < 0 ? 0 : rawSelected, rowCount - 1))
	const scrollStart = Math.min(Math.max(0, rowCount - visibleRows), Math.max(0, selectedRow - Math.floor(visibleRows / 2)))
	const visiblePickerSlice = pickerActive ? pickerResults.slice(scrollStart, scrollStart + visibleRows) : []
	const visibleTreeSlice = pickerActive ? [] : treeRows.slice(scrollStart, scrollStart + visibleRows)
	const renderedCount = rowCount === 0 ? 1 : pickerActive ? visiblePickerSlice.length : visibleTreeSlice.length
	const blankRows = Math.max(0, visibleRows - renderedCount)

	const hintItems = pickerActive
		? [
				{ key: "↑↓", label: "move" },
				{ key: "↵", label: "open" },
				{ key: "⎋", label: "back" },
			]
		: [
				{ key: "[]", label: "prev/next" },
				{ key: "f", label: "filter" },
				{ key: "⇧F", label: "hide" },
			]

	return (
		<box width={width} height={height} flexDirection="column" backgroundColor={colors.background}>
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
					const stats = diffFileStats(entry.file)
					const statsText = diffFileStatsText(stats) || "0"
					const statsWidth = Math.min(10, Math.max(3, statsText.length))
					const icon = fileIconForPath(entry.file.name)
					const iconPrefixWidth = 2
					const nameWidth = Math.max(1, innerWidth - iconPrefixWidth - statsWidth - 1)
					const isSelected = entry.index === pickerResults[selectedRow]?.index
					const handleMouseDown = function (this: unknown, event: MouseEvent) {
						if (event.button !== 0) return
						onSelectFile(entry.index)
					}
					const truncated = truncatePath(entry.file.name, nameWidth)
					// MatchedCell indices reference positions in the *original* string; if we
					// head-truncated, those indices no longer line up, so drop the highlight.
					const showMatches = Boolean(entry.matchIndexes && truncated === entry.file.name)
					return (
						<box
							key={`${entry.index}:${entry.file.name}`}
							flexDirection="row"
							height={1}
							paddingLeft={1}
							paddingRight={1}
							onMouseDown={handleMouseDown}
							backgroundColor={isSelected ? colors.selectedBg : colors.background}
						>
							<TextLine width={innerWidth} bg={isSelected ? colors.selectedBg : undefined} fg={isSelected ? colors.selectedText : colors.text}>
								<span fg={icon.color}>{`${icon.glyph} `}</span>
								{showMatches ? (
									<MatchedCell text={truncated} width={nameWidth} query={pickerQuery} matchIndexes={entry.matchIndexes ?? []} />
								) : (
									<span fg={isSelected ? colors.selectedText : colors.text}>{fitCell(truncated, nameWidth)}</span>
								)}
								<span> </span>
								<CompactFileStats stats={stats} width={statsWidth} selected={isSelected} />
							</TextLine>
						</box>
					)
				})
			) : (
				visibleTreeSlice.map((row) => {
					const indent = "  ".repeat(row.depth)
					if (row.kind === "dir") {
						const folder = folderIcon(row.collapsed)
						const chevron = row.collapsed ? "▸" : "▾"
						const prefixWidth = indent.length + 4
						const countSuffix = row.collapsed ? ` ${row.fileCount}` : ""
						const labelWidth = Math.max(1, innerWidth - prefixWidth - countSuffix.length)
						const label = truncatePath(row.label, labelWidth)
						const handleMouseDown = function (this: unknown, event: MouseEvent) {
							if (event.button !== 0) return
							toggleDir(row.path)
						}
						return (
							<box key={`dir:${row.path}`} flexDirection="row" height={1} paddingLeft={1} paddingRight={1} onMouseDown={handleMouseDown} backgroundColor={colors.background}>
								<TextLine width={innerWidth} fg={colors.muted}>
									<span>{indent}</span>
									<span fg={colors.muted}>{`${chevron} `}</span>
									<span fg={folder.color}>{`${folder.glyph} `}</span>
									<span fg={colors.muted}>{fitCell(label, labelWidth)}</span>
									{countSuffix ? <span fg={colors.separator}>{countSuffix}</span> : null}
								</TextLine>
							</box>
						)
					}

					const stats = diffFileStats(row.file)
					const statsText = diffFileStatsText(stats) || "0"
					const statsWidth = Math.min(10, Math.max(3, statsText.length))
					const icon = fileIconForPath(row.file.name)
					const prefixWidth = indent.length + 2
					const nameWidth = Math.max(1, innerWidth - prefixWidth - statsWidth - 1)
					const isSelected = row.index === currentFileIndex
					const handleMouseDown = function (this: unknown, event: MouseEvent) {
						if (event.button !== 0) return
						onSelectFile(row.index)
					}
					return (
						<box
							key={`file:${row.index}:${row.file.name}`}
							flexDirection="row"
							height={1}
							paddingLeft={1}
							paddingRight={1}
							onMouseDown={handleMouseDown}
							backgroundColor={isSelected ? colors.selectedBg : colors.background}
						>
							<TextLine width={innerWidth} bg={isSelected ? colors.selectedBg : undefined} fg={isSelected ? colors.selectedText : colors.text}>
								<span>{indent}</span>
								<span fg={icon.color}>{`${icon.glyph} `}</span>
								<span fg={isSelected ? colors.selectedText : colors.text}>{fitCell(row.label, nameWidth)}</span>
								<span> </span>
								<CompactFileStats stats={stats} width={statsWidth} selected={isSelected} />
							</TextLine>
						</box>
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
