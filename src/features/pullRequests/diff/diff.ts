import { Data, Schema } from "effect"
import type { DiffCommentSide, PullRequestReviewComment } from "../model/domain.js"
import type { DiffFileStats } from "../diffStatistics.js"
import { anchorsForDiffRows, hunkHeaderPattern, layoutDiffFile, type DiffRow } from "./diffModel.js"
import { diffLanguage } from "./diffLanguage.js"

export const DiffView = Schema.Literals(["unified", "split"])
export type DiffView = Schema.Schema.Type<typeof DiffView>

export const DiffWrapMode = Schema.Literals(["none", "word"])
export type DiffWrapMode = Schema.Schema.Type<typeof DiffWrapMode>

export const DiffCommentKind = Schema.Literals(["addition", "deletion", "context"])
export type DiffCommentKind = Schema.Schema.Type<typeof DiffCommentKind>

export type DiffFileStatus = "A" | "M" | "D" | "R"

export interface DiffFilePatch {
	readonly name: string
	readonly filetype: string | undefined
	readonly patch: string
}

export interface StackedDiffFilePatch {
	readonly file: DiffFilePatch
	readonly index: number
	readonly headerLine: number
	readonly diffStartLine: number
	readonly diffHeight: number
	readonly digits: number
	readonly rows: readonly DiffRow[]
}

export interface DiffCommentAnchor {
	readonly path: string
	readonly line: number
	readonly side: DiffCommentSide
	readonly kind: DiffCommentKind
	readonly renderLine: number
	readonly endRenderLine: number
	readonly text: string
}

export type StackedDiffCommentAnchor = DiffCommentAnchor & {
	readonly fileIndex: number
	readonly localRenderLine: number
}

export type PullRequestDiffState = Data.TaggedEnum<{
	Loading: {}
	Ready: { readonly patch: string; readonly files: readonly DiffFilePatch[] }
	Error: { readonly error: string }
}>

export const PullRequestDiffState = Data.taggedEnum<PullRequestDiffState>()

const unquoteDiffPath = (path: string) => path.replace(/^"|"$/g, "").replace(/^a\//, "").replace(/^b\//, "")

const readDiffPath = (value: string, start: number) => {
	if (value[start] === '"') {
		for (let index = start + 1; index < value.length; index++) {
			if (value[index] === '"' && value[index - 1] !== "\\") {
				const raw = value.slice(start, index + 1)
				try {
					return { path: JSON.parse(raw) as string, end: index + 1 }
				} catch {
					return { path: raw, end: index + 1 }
				}
			}
		}
	}

	const end = value.slice(start).search(/\s/)
	const pathEnd = end >= 0 ? start + end : value.length
	return { path: value.slice(start, pathEnd), end: pathEnd }
}

const parseDiffGitPaths = (line: string) => {
	const prefix = "diff --git "
	if (!line.startsWith(prefix)) return null
	const left = readDiffPath(line, prefix.length)
	const rightStart = line.slice(left.end).search(/\S/)
	if (rightStart < 0) return null
	const right = readDiffPath(line, left.end + rightStart)
	return [left.path, right.path] as const
}

const patchFileName = (patch: string) => {
	const diffLine = patch.split("\n").find((line) => line.startsWith("diff --git "))
	if (diffLine) {
		const paths = parseDiffGitPaths(diffLine)
		if (paths) {
			const next = unquoteDiffPath(paths[1])
			if (next !== "/dev/null") return next
			return unquoteDiffPath(paths[0])
		}
	}

	const nextLine = patch.split("\n").find((line) => line.startsWith("+++ "))
	return nextLine ? unquoteDiffPath(nextLine.slice(4).trim()) : "diff"
}

const formatHunkRange = (start: string, count: number) => `${start},${count}`

const normalizeHunkLineCounts = (patch: string) => {
	const lines = patch.split("\n")
	const normalized = [...lines]

	for (let index = 0; index < lines.length; index++) {
		const match = lines[index]!.match(hunkHeaderPattern)
		if (!match) continue

		let oldCount = 0
		let newCount = 0
		for (let lineIndex = index + 1; lineIndex < lines.length; lineIndex++) {
			const line = lines[lineIndex]!
			if (line.startsWith("@@ ") || line.startsWith("diff --git ")) break

			const prefix = line[0]
			if (prefix === " ") {
				oldCount += 1
				newCount += 1
			} else if (prefix === "-") {
				oldCount += 1
			} else if (prefix === "+") {
				newCount += 1
			}
		}

		normalized[index] = `@@ -${formatHunkRange(match[1]!, oldCount)} +${formatHunkRange(match[3]!, newCount)} @@${match[5]!}`
	}

	return normalized.join("\n")
}

const whitespaceComparableText = (text: string) => text.replace(/\s+/g, "")
const MAX_WHITESPACE_LCS_CELLS = 40_000

const linearWhitespaceEquivalentMatches = (deletions: readonly string[], additions: readonly string[]) => {
	const additionsByKey = new Map<string, number[]>()
	const cursors = new Map<string, number>()
	for (let index = 0; index < additions.length; index++) {
		const key = whitespaceComparableText(additions[index]!.slice(1))
		let bucket = additionsByKey.get(key)
		if (!bucket) {
			bucket = []
			additionsByKey.set(key, bucket)
		}
		bucket.push(index)
	}

	const matches: Array<{ readonly oldIndex: number; readonly newIndex: number }> = []
	let minimumNewIndex = 0
	for (let oldIndex = 0; oldIndex < deletions.length; oldIndex++) {
		const key = whitespaceComparableText(deletions[oldIndex]!.slice(1))
		const candidates = additionsByKey.get(key)
		if (!candidates) continue
		let cursor = cursors.get(key) ?? 0
		while (cursor < candidates.length && candidates[cursor]! < minimumNewIndex) cursor++
		const newIndex = candidates[cursor]
		if (newIndex === undefined) continue
		matches.push({ oldIndex, newIndex })
		cursors.set(key, cursor + 1)
		minimumNewIndex = newIndex + 1
	}
	return matches
}

const whitespaceEquivalentMatches = (deletions: readonly string[], additions: readonly string[]) => {
	if ((deletions.length + 1) * (additions.length + 1) > MAX_WHITESPACE_LCS_CELLS) {
		return linearWhitespaceEquivalentMatches(deletions, additions)
	}

	const oldKeys = deletions.map((line) => whitespaceComparableText(line.slice(1)))
	const newKeys = additions.map((line) => whitespaceComparableText(line.slice(1)))
	const lengths = Array.from({ length: oldKeys.length + 1 }, () => Array<number>(newKeys.length + 1).fill(0))

	for (let oldIndex = oldKeys.length - 1; oldIndex >= 0; oldIndex--) {
		for (let newIndex = newKeys.length - 1; newIndex >= 0; newIndex--) {
			lengths[oldIndex]![newIndex] =
				oldKeys[oldIndex] === newKeys[newIndex] ? lengths[oldIndex + 1]![newIndex + 1]! + 1 : Math.max(lengths[oldIndex + 1]![newIndex]!, lengths[oldIndex]![newIndex + 1]!)
		}
	}

	const matches: Array<{ readonly oldIndex: number; readonly newIndex: number }> = []
	let oldIndex = 0
	let newIndex = 0
	while (oldIndex < oldKeys.length && newIndex < newKeys.length) {
		if (oldKeys[oldIndex] === newKeys[newIndex]) {
			matches.push({ oldIndex, newIndex })
			oldIndex++
			newIndex++
		} else if (lengths[oldIndex + 1]![newIndex]! >= lengths[oldIndex]![newIndex + 1]!) {
			oldIndex++
		} else {
			newIndex++
		}
	}

	return matches
}

const mergeWhitespaceEquivalentChanges = (deletions: readonly string[], additions: readonly string[]) => {
	const matches = whitespaceEquivalentMatches(deletions, additions)
	const merged: string[] = []
	let oldCursor = 0
	let newCursor = 0

	for (const match of matches) {
		while (oldCursor < match.oldIndex) merged.push(deletions[oldCursor++]!)
		while (newCursor < match.newIndex) merged.push(additions[newCursor++]!)
		merged.push(` ${additions[match.newIndex]!.slice(1)}`)
		oldCursor = match.oldIndex + 1
		newCursor = match.newIndex + 1
	}

	while (oldCursor < deletions.length) merged.push(deletions[oldCursor++]!)
	while (newCursor < additions.length) merged.push(additions[newCursor++]!)
	return merged
}

const minimizeWhitespaceHunk = (header: string, body: readonly string[]) => {
	const minimized: string[] = []
	let deletions: string[] = []
	let additions: string[] = []

	const flushChangeBlock = () => {
		if (deletions.length === 0 && additions.length === 0) return
		minimized.push(...mergeWhitespaceEquivalentChanges(deletions, additions))
		deletions = []
		additions = []
	}

	for (const line of body) {
		const firstChar = line[0]
		if (firstChar === "-") {
			deletions.push(line)
			continue
		}

		if (firstChar === "+") {
			additions.push(line)
			continue
		}

		flushChangeBlock()
		minimized.push(line)
	}

	flushChangeBlock()
	return minimized.some((line) => line[0] === "-" || line[0] === "+") ? [header, ...minimized] : []
}

export const minimizeWhitespacePatch = (patch: string) => {
	const lines = patch.split("\n")
	const minimized: string[] = []

	for (let index = 0; index < lines.length;) {
		const line = lines[index]!
		if (!line.match(hunkHeaderPattern)) {
			minimized.push(line)
			index++
			continue
		}

		let end = index + 1
		while (end < lines.length && !lines[end]!.match(hunkHeaderPattern) && !lines[end]!.startsWith("diff --git ")) end++
		minimized.push(...minimizeWhitespaceHunk(line, lines.slice(index + 1, end)))
		index = end
	}

	return normalizeHunkLineCounts(minimized.join("\n")).replace(/\n+$/, "")
}

export const minimizeWhitespaceDiffFiles = (files: readonly DiffFilePatch[]): readonly DiffFilePatch[] =>
	files.flatMap((file) => {
		const patch = minimizeWhitespacePatch(file.patch)
		if (file.patch.split("\n").some((line) => line.match(hunkHeaderPattern)) && !patch.split("\n").some((line) => line.match(hunkHeaderPattern))) return []
		return [{ ...file, patch }]
	})

export const splitPatchFiles = (patch: string): readonly DiffFilePatch[] => {
	const trimmed = patch.replace(/\n+$/, "")
	if (trimmed.length === 0) return []

	const matches = [...trimmed.matchAll(/^diff --git .+$/gm)]
	if (matches.length === 0) {
		return [{ name: "diff", filetype: undefined, patch: trimmed }]
	}

	return matches.map((match, index) => {
		const start = match.index ?? 0
		const end = index + 1 < matches.length ? (matches[index + 1]!.index ?? trimmed.length) : trimmed.length
		const filePatch = normalizeHunkLineCounts(trimmed.slice(start, end).replace(/\n+$/, ""))
		const name = patchFileName(filePatch)
		return { name, filetype: diffLanguage(name), patch: filePatch }
	})
}

export const safeDiffFileIndex = (files: readonly DiffFilePatch[], index: number) => (files.length > 0 ? Math.max(0, Math.min(index, files.length - 1)) : 0)

export const buildStackedDiffFiles = (files: readonly DiffFilePatch[], view: DiffView, wrapMode: DiffWrapMode, width: number): readonly StackedDiffFilePatch[] => {
	let offset = 0
	return files.map((file, index) => {
		const body = layoutDiffFile(file, view, wrapMode, width)
		const rows: DiffRow[] = []
		if (index > 0) rows.push({ kind: "file-separator" })
		rows.push({ kind: "file-header" }, { kind: "file-header-divider" })
		const diffHeight = body.rows.length
		const separatorBefore = index === 0 ? 0 : 1
		const headerLine = offset + separatorBefore
		const stackedFile = {
			file,
			index,
			headerLine,
			diffStartLine: headerLine + 2,
			diffHeight,
			digits: body.digits,
			rows: rows.concat(body.rows),
		} satisfies StackedDiffFilePatch
		offset += separatorBefore + 2 + diffHeight
		return stackedFile
	})
}

export const stackedDiffFileIndexAtLine = (stackedFiles: readonly StackedDiffFilePatch[], line: number) => {
	let low = 0
	let high = stackedFiles.length - 1
	let match = -1
	while (low <= high) {
		const mid = (low + high) >>> 1
		if (stackedFiles[mid]!.headerLine <= line) {
			match = mid
			low = mid + 1
		} else {
			high = mid - 1
		}
	}
	return match
}

export const stackedDiffFileAtLine = (stackedFiles: readonly StackedDiffFilePatch[], line: number) => stackedFiles[stackedDiffFileIndexAtLine(stackedFiles, line)]

export const diffCommentLocationKey = (location: Pick<PullRequestReviewComment, "path" | "side" | "line">) => `${location.path}:${location.side}:${location.line}`

export const diffCommentSideLabel = (anchor: Pick<DiffCommentAnchor, "side">) => (anchor.side === "RIGHT" ? "→" : "←")

export const diffCommentLineLabel = (anchor: Pick<DiffCommentAnchor, "side" | "line">) => `${anchor.side === "RIGHT" ? "+" : "-"}${anchor.line}`

export const diffCommentAnchorLabel = (anchor: Pick<DiffCommentAnchor, "side" | "line">) => `${diffCommentSideLabel(anchor)} ${diffCommentLineLabel(anchor)}`

const fileStatusCache = new WeakMap<DiffFilePatch, DiffFileStatus>()

export const diffFileStatus = (file: DiffFilePatch): DiffFileStatus => {
	const cached = fileStatusCache.get(file)
	if (cached) return cached
	let status: DiffFileStatus = "M"
	for (const line of file.patch.split("\n")) {
		if (line.startsWith("@@ ")) break
		if (line.startsWith("rename from ") || line.startsWith("rename to ")) {
			status = "R"
			break
		}
		if (line === "--- /dev/null" || line.startsWith("new file mode ")) {
			status = "A"
			break
		}
		if (line === "+++ /dev/null" || line.startsWith("deleted file mode ")) {
			status = "D"
			break
		}
	}
	fileStatusCache.set(file, status)
	return status
}

const fileStatsCache = new WeakMap<DiffFilePatch, DiffFileStats>()

export const diffFileStats = (file: DiffFilePatch): DiffFileStats => {
	const cached = fileStatsCache.get(file)
	if (cached) return cached
	let additions = 0
	let deletions = 0
	let inHunk = false

	for (const line of file.patch.split("\n")) {
		const hunk = line.match(hunkHeaderPattern)
		if (hunk) {
			inHunk = true
			continue
		}

		if (!inHunk) continue
		const firstChar = line[0]
		if (firstChar === "+") additions++
		else if (firstChar === "-") deletions++
	}

	const stats = { additions, deletions }
	fileStatsCache.set(file, stats)
	return stats
}

export const getDiffCommentAnchors = (file: DiffFilePatch, view: DiffView = "unified", wrapMode: DiffWrapMode = "none", width = 120): readonly DiffCommentAnchor[] =>
	anchorsForDiffRows(file.name, layoutDiffFile(file, view, wrapMode, width).rows)

export const getStackedDiffCommentAnchors = (stackedFiles: readonly StackedDiffFilePatch[]): readonly StackedDiffCommentAnchor[] =>
	stackedFiles.flatMap(({ file, index, rows, headerLine, diffStartLine }) =>
		anchorsForDiffRows(file.name, rows, headerLine - (index > 0 ? 1 : 0)).map((anchor) => ({
			...anchor,
			fileIndex: index,
			localRenderLine: anchor.renderLine - diffStartLine,
		})),
	)

export const diffAnchorAtRenderLine = <Anchor extends Pick<DiffCommentAnchor, "renderLine" | "endRenderLine" | "side">>(
	anchors: readonly Anchor[],
	row: number,
	side: DiffCommentSide | null,
) => {
	let fallback: Anchor | undefined
	for (const anchor of anchors) {
		if (anchor.renderLine > row) break
		if (anchor.endRenderLine < row) continue
		if (anchor.side === side || side === null) return anchor
		fallback ??= anchor
	}
	return fallback ?? null
}

export const verticalDiffAnchor = <Anchor extends Pick<DiffCommentAnchor, "renderLine" | "side">>(
	anchors: readonly Anchor[],
	currentAnchor: Anchor | null,
	delta: number,
	preferredSide: DiffCommentSide | null = null,
) => {
	if (anchors.length === 0) return null
	const rows = [...new Set(anchors.map((anchor) => anchor.renderLine))].sort((left, right) => left - right)
	const current = currentAnchor && anchors.includes(currentAnchor) ? currentAnchor : anchors[0]!
	const currentRowIndex = Math.max(0, rows.indexOf(current.renderLine))
	const nextRow = rows[Math.max(0, Math.min(rows.length - 1, currentRowIndex + delta))]
	if (nextRow === undefined) return null
	const targetSide = preferredSide ?? current.side
	return anchors.find((anchor) => anchor.renderLine === nextRow && anchor.side === targetSide) ?? anchors.find((anchor) => anchor.renderLine === nextRow) ?? null
}

export const diffAnchorOnSide = <Anchor extends Pick<DiffCommentAnchor, "renderLine" | "side">>(anchors: readonly Anchor[], currentAnchor: Anchor | null, side: DiffCommentSide) =>
	currentAnchor ? (anchors.find((anchor) => anchor.renderLine === currentAnchor.renderLine && anchor.side === side) ?? null) : null

export const nearestDiffAnchorForLocation = <Anchor extends Pick<DiffCommentAnchor, "path" | "line" | "side" | "renderLine">>(
	anchors: readonly Anchor[],
	target: Anchor,
): Anchor | null => {
	const exact = anchors.find((anchor) => anchor.path === target.path && anchor.side === target.side && anchor.line === target.line)
	if (exact) return exact

	const nearestByLine = (candidates: readonly Anchor[]) =>
		candidates.reduce<Anchor | null>((nearest, anchor) => {
			if (!nearest) return anchor
			const distance = Math.abs(anchor.line - target.line)
			const nearestDistance = Math.abs(nearest.line - target.line)
			if (distance < nearestDistance) return anchor
			if (distance === nearestDistance && anchor.renderLine < nearest.renderLine) return anchor
			return nearest
		}, null)

	return (
		nearestByLine(anchors.filter((anchor) => anchor.path === target.path && anchor.side === target.side)) ??
		nearestByLine(anchors.filter((anchor) => anchor.path === target.path)) ??
		null
	)
}

export const nearestDiffCommentAnchorIndex = (anchors: readonly DiffCommentAnchor[], renderLine: number) => {
	if (anchors.length === 0) return 0
	const nextIndex = anchors.findIndex((anchor) => anchor.renderLine >= renderLine)
	return nextIndex >= 0 ? nextIndex : anchors.length - 1
}

export interface DiffHunkTarget<Anchor extends Pick<DiffCommentAnchor, "renderLine" | "side">> {
	readonly headerRenderLine: number
	readonly anchor: Anchor
}

export const diffHunkHeaderRenderLines = (stackedFiles: readonly StackedDiffFilePatch[]): readonly number[] => {
	const lines: number[] = []
	for (const stackedFile of stackedFiles) {
		const offset = stackedFile.headerLine - (stackedFile.index > 0 ? 1 : 0)
		for (const [rowIndex, row] of stackedFile.rows.entries()) {
			if (row.kind === "hunk-header") lines.push(offset + rowIndex)
		}
	}
	return lines
}

export const adjacentDiffHunkTarget = <Anchor extends Pick<DiffCommentAnchor, "renderLine" | "side">>(
	stackedFiles: readonly StackedDiffFilePatch[],
	anchors: readonly Anchor[],
	currentAnchor: Anchor | null,
	delta: 1 | -1,
	preferredSide: DiffCommentSide | null = null,
): DiffHunkTarget<Anchor> | null => {
	if (anchors.length === 0) return null
	const targetSide = preferredSide ?? currentAnchor?.side ?? null
	const hunkTargets: DiffHunkTarget<Anchor>[] = []
	for (const headerRenderLine of diffHunkHeaderRenderLines(stackedFiles)) {
		const first = anchors.find((anchor) => anchor.renderLine > headerRenderLine)
		if (!first) continue
		const preferred = targetSide ? anchors.find((anchor) => anchor.renderLine === first.renderLine && anchor.side === targetSide) : undefined
		hunkTargets.push({ headerRenderLine, anchor: preferred ?? first })
	}
	if (hunkTargets.length === 0) return null
	if (!currentAnchor) return delta > 0 ? hunkTargets[0]! : hunkTargets[hunkTargets.length - 1]!
	if (delta > 0) {
		return hunkTargets.find((target) => target.anchor.renderLine > currentAnchor.renderLine) ?? null
	}
	for (let index = hunkTargets.length - 1; index >= 0; index--) {
		if (hunkTargets[index]!.anchor.renderLine < currentAnchor.renderLine) return hunkTargets[index]!
	}
	return null
}

export const formatDiffSelectionForCopy = (
	selectedAnchor: Pick<DiffCommentAnchor, "text"> | null,
	rangeAnchors: readonly Pick<DiffCommentAnchor, "text">[],
): { readonly text: string; readonly lineCount: number } | null => {
	if (rangeAnchors.length > 0) {
		return { text: rangeAnchors.map((anchor) => anchor.text).join("\n"), lineCount: rangeAnchors.length }
	}
	if (selectedAnchor) {
		return { text: selectedAnchor.text, lineCount: 1 }
	}
	return null
}

export const patchRenderableLineCount = (patch: string, view: DiffView, wrapMode: DiffWrapMode, width: number) =>
	layoutDiffFile({ name: "", patch, filetype: undefined }, view, wrapMode, width).rows.length
