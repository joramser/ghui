import { useEffect, useMemo, useRef } from "react"
import { TextAttributes, type ScrollBoxRenderable } from "@opentui/core"
import type { PullRequestComment } from "../model/domain.js"
import { colors } from "../../../preferences/colors.js"
import { AvatarImage, useAvatarSupport } from "../../../ui/avatars.js"
import {
	commentBodyRows,
	commentCountText,
	commentMetaParts,
	CommentSegments,
	CommentSegmentsLine,
	QUOTE_HEADER_RE,
	stripQuoteHeader,
	type CommentDisplayLine,
	type CommentMetaParts,
	type CommentSegment,
} from "./commentDisplay.js"
import { truncateConversationPath } from "./commentDisplay.js"
import { centerCell, Divider, Filler, PaddedRow, PlainLine, TextLine } from "../../../ui/primitives.js"
import { shortRepoName } from "../presentation.js"
import { commentsHeaderStatus, commentsPaneMode, type CommentLoadState } from "./loadState.js"

const META_PREFIX_WIDTH = 2 // "• "
const PLACEHOLDER_KEY = "__placeholder_new_comment"

// Comments view always exposes one virtual "+ Add new comment" row at the
// bottom, so the selectable row count is comments.length + this.
const PLACEHOLDER_ROWS = 1
export const commentsViewRowCount = (count: number) => count + PLACEHOLDER_ROWS

// Cap nesting depth — deep chains otherwise eat the pane width.
const MAX_INDENT_LEVELS = 3
const REPLY_INDENT_COLS = 4

interface CommentBlock {
	readonly key: string
	readonly comment: PullRequestComment | null
	readonly meta: CommentDisplayLine
	readonly metaParts?: CommentMetaParts
	readonly body: readonly CommentDisplayLine[]
	readonly height: number
	readonly indent: number
	readonly isPlaceholder: boolean
}

const reviewContextGroups = (comment: PullRequestComment, width: number): readonly (readonly { readonly text: string; readonly fg: string }[])[] => {
	if (comment._tag !== "review-comment") return []
	const pathLabel = `${comment.path}:${comment.line}`
	const room = Math.max(8, width - META_PREFIX_WIDTH - comment.author.length - 16)
	return [[{ text: truncateConversationPath(pathLabel, room), fg: colors.inlineCode }]]
}

// GitHub doesn't thread issue comments, so `issueQuoteParent` reverse-engineers
// the parent from the `> @author wrote:` header that `quotedReplyBody` writes.
// `collapseWhitespace` makes the body comparison tolerant of the blank line
// the parent inserts between its own quote header and reply text.
const collapseWhitespace = (text: string): string =>
	text
		.split("\n")
		.map((line) => line.trimEnd())
		.filter((line) => line.length > 0)
		.join("\n")
		.trim()

const issueQuoteParent = (
	comment: PullRequestComment & { readonly _tag: "comment" },
	candidates: readonly PullRequestComment[],
	collapsedById: Map<string, string>,
): string | null => {
	const match = QUOTE_HEADER_RE.exec(comment.body)
	if (!match) return null
	const author = match[1] ?? ""
	const quoted = collapseWhitespace(
		(match[2] ?? "")
			.split("\n")
			.map((line) => line.replace(/^>\s?/, ""))
			.join("\n"),
	)
	if (quoted.length === 0) return null
	for (const candidate of candidates) {
		if (candidate.id === comment.id) continue
		if (candidate._tag === "review-comment") continue
		if (candidate.author !== author) continue
		const body = collapsedById.get(candidate.id) ?? ""
		if (body.length === 0) continue
		if (body === quoted || body.startsWith(quoted) || quoted.startsWith(body)) return candidate.id
	}
	return null
}

export interface OrderedComment {
	readonly comment: PullRequestComment
	readonly indent: number
}

// Order comments so replies sit right after their parent: review threads via
// `inReplyTo`, issue-comment quote replies via the heuristic above. Threads
// with the latest activity come first. Replies render at the parent's depth + 1
// (capped at MAX_INDENT_LEVELS so deep chains don't run off the pane).
export const orderCommentsForDisplay = (comments: readonly PullRequestComment[]): readonly OrderedComment[] => {
	const byId = new Map<string, PullRequestComment>()
	const quotableBodies = new Map<string, string>()
	for (const comment of comments) {
		byId.set(comment.id, comment)
		if (comment._tag !== "review-comment") quotableBodies.set(comment.id, collapseWhitespace(comment.body))
	}

	const parentIdFor = (comment: PullRequestComment): string | null => {
		if (comment._tag === "review-comment") return comment.inReplyTo
		return comment._tag === "comment" ? issueQuoteParent(comment, comments, quotableBodies) : null
	}

	const childrenByParent = new Map<string, PullRequestComment[]>()
	const roots: PullRequestComment[] = []
	for (const comment of comments) {
		const parentId = parentIdFor(comment)
		if (parentId && byId.has(parentId)) {
			const list = childrenByParent.get(parentId) ?? []
			list.push(comment)
			childrenByParent.set(parentId, list)
		} else {
			roots.push(comment)
		}
	}

	const timestamp = (comment: PullRequestComment) => comment.createdAt?.getTime() ?? 0
	const visited = new Set<string>()
	const threads = roots.map((root) => {
		const entries: OrderedComment[] = []
		let latest = timestamp(root)
		const visit = (comment: PullRequestComment, indent: number): void => {
			if (visited.has(comment.id)) return
			visited.add(comment.id)
			latest = Math.max(latest, timestamp(comment))
			entries.push({ comment, indent: Math.min(indent, MAX_INDENT_LEVELS) })
			const children = childrenByParent.get(comment.id) ?? []
			children.sort((left, right) => timestamp(right) - timestamp(left))
			for (const child of children) visit(child, indent + 1)
		}
		visit(root, 0)
		return { latest, entries }
	})
	return threads.sort((left, right) => right.latest - left.latest).flatMap((thread) => thread.entries)
}

const buildBlocks = (ordered: readonly OrderedComment[], width: number): readonly CommentBlock[] =>
	ordered.map(({ comment, indent }) => {
		const usableWidth = Math.max(8, width - indent * REPLY_INDENT_COLS)
		// Don't repeat the file path for replies — the thread root carries it.
		const groups = indent > 0 ? [] : reviewContextGroups(comment, usableWidth)
		const marker = indent > 0 ? { text: "↳", fg: colors.muted } : undefined
		const metaParts = commentMetaParts({ item: comment, groups, marker, markerLabel: comment._tag === "review-body" ? "Review" : null })
		const meta: CommentDisplayLine = {
			key: `${comment.id}:meta`,
			segments: [...metaParts.prefix, ...metaParts.suffix],
		}
		// When nested, the parent is right above — the quote header becomes noise.
		const renderedBody = indent > 0 && comment._tag === "comment" ? stripQuoteHeader(comment.body) : comment.body
		const body = commentBodyRows({ keyPrefix: comment.id, body: renderedBody, width: usableWidth })
		// Reserve 1 spacer line between blocks for breathing room.
		return { key: comment.id, comment, meta, metaParts, body, height: 1 + body.length + 1, indent, isPlaceholder: false }
	})

const placeholderBlock: CommentBlock = {
	key: PLACEHOLDER_KEY,
	comment: null,
	meta: { key: `${PLACEHOLDER_KEY}:meta`, segments: [] },
	body: [],
	height: 1,
	indent: 0,
	isPlaceholder: true,
}

const blockOffsets = (blocks: readonly CommentBlock[]): readonly number[] => {
	const offsets: number[] = []
	let cursor = 0
	for (const block of blocks) {
		offsets.push(cursor)
		cursor += block.height
	}
	return offsets
}

const withReplyIndent = (segments: readonly CommentSegment[], indent: number): readonly CommentSegment[] =>
	indent === 0 ? segments : [{ text: " ".repeat(indent * REPLY_INDENT_COLS), fg: colors.muted }, ...segments]

export const CommentsPane = ({
	item,
	comments,
	orderedComments,
	loadState,
	selectedIndex,
	contentWidth,
	paneWidth,
	height,
	loadingIndicator,
	themeGeneration,
	showScrollbar,
	showSubjectHeader,
}: {
	item: { readonly repository: string; readonly number: number }
	comments: readonly PullRequestComment[]
	orderedComments: readonly OrderedComment[]
	loadState: CommentLoadState
	selectedIndex: number
	contentWidth: number
	paneWidth: number
	height: number
	loadingIndicator: string
	themeGeneration: number
	showScrollbar: boolean
	showSubjectHeader: boolean
}) => {
	// oxlint-disable-next-line react-hooks/exhaustive-deps -- themeGeneration invalidates module-level theme colors
	const realBlocks = useMemo(() => buildBlocks(orderedComments, contentWidth), [orderedComments, contentWidth, themeGeneration])
	const blocks = useMemo<readonly CommentBlock[]>(() => [...realBlocks, placeholderBlock], [realBlocks])
	const offsets = useMemo(() => blockOffsets(blocks), [blocks])
	const scrollboxRef = useRef<ScrollBoxRenderable | null>(null)
	const safeIndex = Math.max(0, Math.min(selectedIndex, blocks.length - 1))
	const avatarSupport = useAvatarSupport()

	const renderSubjectHeader = () => {
		const repo = shortRepoName(item.repository)
		const count = commentsHeaderStatus(loadState, commentCountText(comments.length), loadingIndicator)
		const left = `Comments #${item.number}  ${repo}`
		const gap = Math.max(2, contentWidth - left.length - count.length)
		return (
			<>
				<PaddedRow>
					<TextLine>
						<span fg={colors.accent} attributes={TextAttributes.BOLD}>
							{left}
						</span>
						<span fg={colors.muted}>{" ".repeat(gap)}</span>
						<span fg={colors.muted}>{count}</span>
					</TextLine>
				</PaddedRow>
				<Divider width={paneWidth} />
			</>
		)
	}

	const bodyHeight = Math.max(1, height - (showSubjectHeader ? 2 : 0))

	const paneMode = commentsPaneMode(loadState)
	const error = loadState.status === "error" ? loadState.error : null
	const errorRows = error !== null && paneMode === "comments" ? 2 : 0
	const blockRows = blocks.reduce((total, block) => total + block.height, 0) + errorRows
	const commentsNeedScroll = paneMode === "comments" && blockRows > bodyHeight

	useEffect(() => {
		if (!commentsNeedScroll) return
		const scrollbox = scrollboxRef.current
		if (!scrollbox) return
		const blockTop = (offsets[safeIndex] ?? 0) + errorRows
		const blockBottom = blockTop + (blocks[safeIndex]?.height ?? 1)
		const viewportTop = scrollbox.scrollTop
		const viewportBottom = viewportTop + bodyHeight
		if (blockTop < viewportTop) scrollbox.scrollTo({ x: 0, y: blockTop })
		else if (blockBottom > viewportBottom) scrollbox.scrollTo({ x: 0, y: Math.max(0, blockBottom - bodyHeight) })
	}, [safeIndex, blocks, offsets, bodyHeight, commentsNeedScroll, errorRows])

	const renderedBlocks = blocks.map((block, index) => {
		const isSelected = index === safeIndex
		if (block.isPlaceholder) {
			return (
				<TextLine key={block.key}>
					<span fg={isSelected ? colors.accent : colors.muted} attributes={isSelected ? TextAttributes.BOLD : 0}>
						+ Add new comment
					</span>
				</TextLine>
			)
		}
		const showAvatar = avatarSupport.enabled && block.comment !== null && block.metaParts !== undefined && contentWidth >= 24
		const prefixSegments = showAvatar && block.metaParts ? withReplyIndent(block.metaParts.prefix, block.indent) : null
		const prefixWidth = prefixSegments ? prefixSegments.reduce((total, segment) => total + segment.text.length, 0) : 0
		return (
			<box key={block.key} flexDirection="column">
				{showAvatar && block.comment && block.metaParts && prefixSegments ? (
					<box height={1} flexDirection="row">
						<box width={prefixWidth} height={1}>
							<text wrapMode="none">
								<CommentSegments segments={prefixSegments} selected={isSelected} />
							</text>
						</box>
						<AvatarImage login={block.comment.author} avatarUrl={block.comment.authorAvatarUrl} width={2} height={1} protocol={avatarSupport.protocol} />
						<box width={1} height={1}>
							<text> </text>
						</box>
						<box flexGrow={1} height={1}>
							<text wrapMode="none" truncate>
								<CommentSegments segments={block.metaParts.suffix} selected={isSelected} />
							</text>
						</box>
					</box>
				) : (
					<CommentSegmentsLine segments={withReplyIndent(block.meta.segments, block.indent)} selected={isSelected} />
				)}
				{block.body.map((line) => (
					<CommentSegmentsLine key={line.key} segments={withReplyIndent(line.segments, block.indent)} />
				))}
				<PlainLine text="" fg={colors.muted} />
			</box>
		)
	})
	const errorBanner =
		error === null ? null : (
			<>
				<PlainLine text={`! Could not load comments: ${error}`} fg={colors.error} />
				<PlainLine text="  Run Refresh comments to retry." fg={colors.muted} />
			</>
		)

	return (
		<box flexDirection="column" height={height} backgroundColor={colors.background}>
			{showSubjectHeader ? renderSubjectHeader() : null}
			<box height={bodyHeight} flexDirection="column">
				{paneMode === "loading" ? (
					<>
						<Filler rows={Math.max(0, Math.floor((bodyHeight - 1) / 2))} prefix="loading-top" />
						<PlainLine text={centerCell(`${loadingIndicator} Loading comments`, contentWidth)} fg={colors.muted} />
						<Filler rows={Math.max(0, Math.ceil((bodyHeight - 1) / 2))} prefix="loading-bottom" />
					</>
				) : paneMode === "error" ? (
					<>
						<Filler rows={Math.max(0, Math.floor((bodyHeight - 2) / 2))} prefix="error-top" />
						<PlainLine text={centerCell(`Could not load comments: ${error ?? "Unknown error"}`, contentWidth)} fg={colors.error} />
						<PlainLine text={centerCell("Run Refresh comments to retry.", contentWidth)} fg={colors.muted} />
						<Filler rows={Math.max(0, Math.ceil((bodyHeight - 2) / 2))} prefix="error-bottom" />
					</>
				) : !commentsNeedScroll ? (
					<box flexGrow={1} flexDirection="column">
						{errorBanner}
						{renderedBlocks}
						<Filler rows={Math.max(0, bodyHeight - blockRows)} prefix="comments-pad" />
					</box>
				) : (
					<scrollbox ref={scrollboxRef} focusable={false} flexGrow={1} verticalScrollbarOptions={{ visible: showScrollbar }}>
						{errorBanner}
						{renderedBlocks}
					</scrollbox>
				)}
			</box>
		</box>
	)
}
