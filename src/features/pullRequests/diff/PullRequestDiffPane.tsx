import type { MouseEvent, ScrollBoxRenderable } from "@opentui/core"
import { useEffect, useMemo, useState, type Ref } from "react"
import type { DiffCommentSide, PullRequestItem, PullRequestReviewComment } from "../model/domain.js"
import { colors, surfaceBackground, type ThemeId } from "../../../preferences/colors.js"
import { CommentBodyLine, commentCountText, commentMetaSegments, CommentSegmentsLine } from "../comments/commentDisplay.js"
import {
	diffCommentAnchorLabel,
	diffCommentLineLabel,
	diffFileStats,
	diffFileStatus,
	stackedDiffFileIndexAtLine,
	type DiffView,
	type PullRequestDiffState,
	type StackedDiffCommentAnchor,
	type StackedDiffFilePatch,
} from "./diff.js"
import { diffFileStatsText, diffStatText, type DiffFileStats } from "../diffStatistics.js"
import { type DiffWhitespaceMode } from "../../../preferences/diffWhitespaceMode.js"
import { LoadingPane, StatusCard } from "../../../ui/statusPane.js"
import { DiffStats } from "../diffStats.js"
import { Divider, fitCell, PaddedRow, PlainLine, TextLine } from "../../../ui/primitives.js"
import { shortRepoName } from "../presentation.js"
import { diffViewport, diffViewportWidth, splitDiffWidths } from "./diffModel.js"
import { diffFileStatusColor, fileIconForPath } from "./fileIcons.js"
import { diffAnchorStyleKey, diffCellStyleFlags, DiffRowView, type DiffRowStyle } from "./DiffRowView.js"
import { getCachedDiffSyntax, highlightDiffFile, type DiffSyntax } from "./syntaxHighlight.js"

const DiffPaneHeader = ({ pullRequest, paneWidth, loadingIndicator }: { pullRequest: PullRequestItem; paneWidth: number; loadingIndicator: string }) => {
	const stats = diffStatText(pullRequest, loadingIndicator)
	const headerWidth = Math.max(24, paneWidth - 2)
	const leftHeader = `#${pullRequest.number} ${shortRepoName(pullRequest.repository)}`
	const headerGap = Math.max(2, headerWidth - leftHeader.length - stats.length)
	return (
		<PaddedRow>
			<TextLine>
				<span fg={colors.count}>#{pullRequest.number}</span>
				<span fg={colors.muted}> {shortRepoName(pullRequest.repository)}</span>
				<span fg={colors.muted}>{" ".repeat(headerGap)}</span>
				<DiffStats pullRequest={pullRequest} loadingIndicator={loadingIndicator} />
			</TextLine>
		</PaddedRow>
	)
}

const FileStats = ({ stats }: { stats: DiffFileStats }) => {
	return (
		<>
			{stats.additions > 0 ? <span fg={colors.status.passing}>{`+${stats.additions}`}</span> : null}
			{stats.additions > 0 && stats.deletions > 0 ? <span fg={colors.muted}> </span> : null}
			{stats.deletions > 0 ? <span fg={colors.status.failing}>{`-${stats.deletions}`}</span> : null}
		</>
	)
}

const FileHeader = ({
	file,
	index,
	count,
	width,
	suffix = "",
	suffixColor = colors.muted,
}: {
	file: StackedDiffFilePatch["file"]
	index: number
	count: number
	width: number
	suffix?: string
	suffixColor?: string
}) => {
	const counter = `${index + 1}/${count}`
	const status = diffFileStatus(file)
	const stats = diffFileStats(file)
	const statsText = diffFileStatsText(stats)
	const icon = fileIconForPath(file.name)
	const nameWidth = Math.max(1, width - counter.length - statsText.length - suffix.length - 9)
	return (
		<TextLine>
			<span fg={colors.muted}>{counter} </span>
			<span fg={diffFileStatusColor(status)}>{`${status} `}</span>
			<span fg={icon.color}>{`${icon.glyph} `}</span>
			<span fg={colors.text}>{fitCell(file.name, nameWidth)}</span>
			{statsText ? <span fg={colors.muted}> </span> : null}
			<FileStats stats={stats} />
			{suffix ? <span fg={suffixColor}>{suffix}</span> : null}
		</TextLine>
	)
}

const VisibleDiffFile = ({
	stackedFile,
	from,
	to,
	width,
	count,
	themeId,
	themeGeneration,
	style,
}: {
	stackedFile: StackedDiffFilePatch
	from: number
	to: number
	width: number
	count: number
	themeId: ThemeId
	themeGeneration: number
	style: DiffRowStyle
}) => {
	const { file, index, digits, rows } = stackedFile
	const cachedSyntax = getCachedDiffSyntax(file, themeId, themeGeneration)
	const [highlight, setHighlight] = useState<{ file: typeof file; themeId: ThemeId; generation: number; syntax: DiffSyntax } | null>(null)
	useEffect(() => {
		if (!file.filetype || cachedSyntax) return
		let active = true
		const timer = setTimeout(() => {
			void highlightDiffFile(file, colors, themeId, themeGeneration).then((syntax) => {
				if (active) setHighlight({ file, themeId, generation: themeGeneration, syntax })
			})
		}, 0)
		return () => {
			active = false
			clearTimeout(timer)
		}
	}, [file, themeId, themeGeneration, cachedSyntax])
	const syntax = cachedSyntax ?? (highlight?.file === file && highlight.themeId === themeId && highlight.generation === themeGeneration ? highlight.syntax : null)
	const themeKey = `${themeId}:${themeGeneration}`
	return (
		<box height={to - from} width={width} flexDirection="column" flexShrink={0}>
			{rows.slice(from, to).map((row, i) => {
				const key = from + i
				switch (row.kind) {
					case "file-header":
						return (
							<PaddedRow key={key}>
								<FileHeader file={file} index={index} count={count} width={width} />
							</PaddedRow>
						)
					case "file-separator":
					case "file-header-divider":
						return <Divider key={key} width={width} />
					default: {
						const leftFlags = row.kind === "unified-line" ? diffCellStyleFlags(row.cell, index, style) : row.kind === "split-line" ? diffCellStyleFlags(row.left, index, style) : 0
						const rightFlags = row.kind === "split-line" ? diffCellStyleFlags(row.right, index, style) : 0
						return <DiffRowView key={key} row={row} width={width} digits={digits} syntax={syntax} themeKey={themeKey} leftFlags={leftFlags} rightFlags={rightFlags} />
					}
				}
			})}
		</box>
	)
}

export const PullRequestDiffPane = ({
	pullRequest,
	diffState,
	stackedFiles,
	scrollTop,
	view,
	whitespaceMode,
	paneWidth,
	height,
	loadingIndicator,
	scrollRef,
	selectedRangeAnchors,
	threadAnchors,
	selectedCommentAnchor,
	selectedCommentLabel,
	selectedCommentThread,
	onSelectCommentLine,
	themeId,
	themeGeneration,
	showScrollbar,
}: {
	pullRequest: PullRequestItem | null
	diffState: PullRequestDiffState | undefined
	stackedFiles: readonly StackedDiffFilePatch[]
	scrollTop: number
	view: DiffView
	whitespaceMode: DiffWhitespaceMode
	paneWidth: number
	height: number
	loadingIndicator: string
	scrollRef: Ref<ScrollBoxRenderable>
	selectedRangeAnchors: readonly StackedDiffCommentAnchor[]
	threadAnchors: readonly StackedDiffCommentAnchor[]
	selectedCommentAnchor: StackedDiffCommentAnchor | null
	selectedCommentLabel: string | null
	selectedCommentThread: readonly PullRequestReviewComment[]
	onSelectCommentLine: (renderLine: number, side: DiffCommentSide | null) => void
	themeId: ThemeId
	themeGeneration: number
	showScrollbar: boolean
}) => {
	const readyFiles = diffState?._tag === "Ready" ? diffState.files : []
	const range = useMemo(() => new Set(selectedRangeAnchors.map(diffAnchorStyleKey)), [selectedRangeAnchors])
	const threads = useMemo(() => new Set(threadAnchors.map(diffAnchorStyleKey)), [threadAnchors])
	const style = { selected: selectedCommentAnchor ? diffAnchorStyleKey(selectedCommentAnchor) : null, range, threads }
	const prefetchBaseIndex = stackedFiles.length > 0 ? Math.max(0, stackedDiffFileIndexAtLine(stackedFiles, Math.max(0, Math.floor(scrollTop)))) : -1

	useEffect(() => {
		if (prefetchBaseIndex < 0) return
		const candidates = [stackedFiles[prefetchBaseIndex - 1]?.file, stackedFiles[prefetchBaseIndex + 1]?.file]
		const timer = setTimeout(() => {
			for (const candidate of candidates) {
				if (candidate?.filetype && !getCachedDiffSyntax(candidate, themeId, themeGeneration)) {
					void highlightDiffFile(candidate, colors, themeId, themeGeneration)
				}
			}
		}, 40)
		return () => clearTimeout(timer)
	}, [stackedFiles, prefetchBaseIndex, themeId, themeGeneration])

	if (!pullRequest) {
		return <LoadingPane content={{ title: "No pull request selected", hint: "Press b to go back" }} width={paneWidth} height={height} />
	}

	if (!diffState || diffState._tag === "Loading") {
		return (
			<box width={paneWidth} height={height} flexDirection="column">
				<DiffPaneHeader pullRequest={pullRequest} paneWidth={paneWidth} loadingIndicator={loadingIndicator} />
				<Divider width={paneWidth} />
				<LoadingPane content={{ title: `${loadingIndicator} Loading diff`, hint: "Fetching patch from GitHub" }} width={paneWidth} height={Math.max(1, height - 2)} />
			</box>
		)
	}

	if (diffState._tag === "Error") {
		return (
			<box width={paneWidth} height={height} flexDirection="column">
				<PaddedRow>
					<PlainLine text={`#${pullRequest.number} ${shortRepoName(pullRequest.repository)} diff`} fg={colors.count} bold />
				</PaddedRow>
				<Divider width={paneWidth} />
				<StatusCard content={{ title: "Could not load diff", hint: diffState.error }} width={paneWidth} />
			</box>
		)
	}

	if (readyFiles.length === 0 || stackedFiles.length === 0) {
		return (
			<LoadingPane
				content={{
					title: whitespaceMode === "ignore" ? "No non-whitespace diff" : "No diff",
					hint: whitespaceMode === "ignore" ? "Use the command palette to show whitespace changes" : "This PR has no patch contents",
				}}
				width={paneWidth}
				height={height}
			/>
		)
	}

	const hasSelectedCommentAnchor = selectedCommentAnchor !== null
	const commentPeek = hasSelectedCommentAnchor && selectedCommentThread.length > 0 ? selectedCommentThread[selectedCommentThread.length - 1]! : null
	const commentPeekMeta =
		commentPeek && selectedCommentAnchor
			? commentMetaSegments({
					item: commentPeek,
					markerLabel: diffCommentLineLabel(selectedCommentAnchor),
					groups: [
						[{ text: commentCountText(selectedCommentThread.length), fg: colors.muted }],
						[
							{ text: "enter", fg: colors.text },
							{ text: " thread", fg: colors.muted },
						],
					],
				})
			: []
	const stickyScrollTop = Math.max(0, Math.floor(scrollTop))
	const stickyArrayIndex = stackedDiffFileIndexAtLine(stackedFiles, stickyScrollTop)
	const stickyFile = stickyArrayIndex >= 0 ? stackedFiles[stickyArrayIndex] : stackedFiles[0]
	const incomingStickyFile = stickyArrayIndex >= 0 ? stackedFiles[stickyArrayIndex + 1] : undefined
	const incomingHeaderDistance = incomingStickyFile ? incomingStickyFile.headerLine - stickyScrollTop : Number.POSITIVE_INFINITY
	const incomingFile = incomingHeaderDistance === 1 ? incomingStickyFile : undefined
	const stickyCommentLabelFor = (stackedFile: StackedDiffFilePatch | undefined) => {
		if (!selectedCommentAnchor) return "  no lines"
		if (selectedCommentAnchor.fileIndex !== stackedFile?.index) return ""
		return `  ${selectedCommentLabel ?? diffCommentAnchorLabel(selectedCommentAnchor)}`
	}
	const stickyCommentColor = selectedCommentAnchor?.side === "LEFT" ? colors.status.failing : colors.status.passing
	const width = diffViewportWidth(paneWidth, showScrollbar)
	const viewportHeight = Math.max(1, height - 2 - (commentPeek ? 3 : 0))
	const lastFile = stackedFiles[stackedFiles.length - 1]!
	const total = lastFile.diffStartLine + lastFile.diffHeight
	const { start, end } = diffViewport(total, scrollTop, viewportHeight)
	const firstVisibleFile = Math.max(0, stackedDiffFileIndexAtLine(stackedFiles, start))
	const visibleFiles = []
	for (let i = firstVisibleFile; i < stackedFiles.length; i++) {
		const stackedFile = stackedFiles[i]!
		const offset = stackedFile.headerLine - (i > 0 ? 1 : 0)
		if (offset >= end) break
		const from = Math.max(0, start - offset)
		const to = Math.min(stackedFile.rows.length, end - offset)
		if (from < to)
			visibleFiles.push(
				<VisibleDiffFile
					key={stackedFile.index}
					stackedFile={stackedFile}
					from={from}
					to={to}
					width={width}
					count={readyFiles.length}
					themeId={themeId}
					themeGeneration={themeGeneration}
					style={style}
				/>,
			)
	}
	const handleDiffMouseDown = function (this: ScrollBoxRenderable, event: MouseEvent) {
		if (event.button !== 0) return
		const localY = event.y - this.viewport.y
		if (localY < 0 || localY >= this.viewport.height) return
		const localX = event.x - this.viewport.x
		if (localX < 0 || localX >= this.viewport.width) return
		const divider = splitDiffWidths(width).left
		if (view === "split" && localX === divider) return
		const side = view === "split" ? (localX < divider ? "LEFT" : "RIGHT") : null
		onSelectCommentLine(Math.max(0, Math.floor(this.scrollTop + localY)), side)
		event.preventDefault()
		event.stopPropagation()
	}

	return (
		<box width={paneWidth} height={height} flexDirection="column">
			<DiffPaneHeader pullRequest={pullRequest} paneWidth={paneWidth} loadingIndicator={loadingIndicator} />
			<Divider width={paneWidth} />
			<scrollbox ref={scrollRef} focusable={false} flexGrow={1} scrollY scrollX={false} verticalScrollbarOptions={{ visible: showScrollbar }} onMouseDown={handleDiffMouseDown}>
				<box height={start} flexShrink={0} />
				{visibleFiles}
				<box height={total - end} flexShrink={0} />
			</scrollbox>
			{stickyFile ? (
				<box position="absolute" top={2} left={0} width={width} height={2} zIndex={10} flexDirection="column" backgroundColor={surfaceBackground()}>
					{incomingFile ? (
						<>
							<Divider width={width} />
							<PaddedRow backgroundColor={surfaceBackground()}>
								<FileHeader
									file={incomingFile.file}
									index={incomingFile.index}
									count={readyFiles.length}
									width={width}
									suffix={stickyCommentLabelFor(incomingFile)}
									suffixColor={stickyCommentColor}
								/>
							</PaddedRow>
						</>
					) : (
						<>
							<PaddedRow backgroundColor={surfaceBackground()}>
								<FileHeader
									file={stickyFile.file}
									index={stickyFile.index}
									count={readyFiles.length}
									width={width}
									suffix={stickyCommentLabelFor(stickyFile)}
									suffixColor={stickyCommentColor}
								/>
							</PaddedRow>
							<Divider width={width} />
						</>
					)}
				</box>
			) : null}
			{commentPeek ? (
				<>
					<Divider width={paneWidth} />
					<PaddedRow>
						<CommentSegmentsLine segments={commentPeekMeta} />
					</PaddedRow>
					<PaddedRow>
						<CommentBodyLine body={commentPeek.body} width={Math.max(1, paneWidth - 2)} />
					</PaddedRow>
				</>
			) : null}
		</box>
	)
}
