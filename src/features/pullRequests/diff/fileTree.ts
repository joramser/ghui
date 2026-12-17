import type { DiffFilePatch } from "./diff.js"

export type DiffFileTreeRow =
	| {
			readonly kind: "dir"
			readonly path: string
			readonly label: string
			readonly depth: number
			readonly collapsed: boolean
			readonly fileCount: number
	  }
	| {
			readonly kind: "file"
			readonly file: DiffFilePatch
			readonly index: number
			readonly label: string
			readonly depth: number
			readonly ancestorPaths: readonly string[]
	  }

interface TreeFileEntry {
	readonly file: DiffFilePatch
	readonly index: number
	readonly label: string
}

interface MutableDirNode {
	readonly name: string
	readonly path: string
	readonly dirs: Map<string, MutableDirNode>
	readonly files: TreeFileEntry[]
}

interface CompactedDirNode {
	readonly label: string
	readonly path: string
	readonly fileCount: number
	readonly dirs: readonly CompactedDirNode[]
	readonly files: readonly TreeFileEntry[]
}

export interface DiffFileTree {
	readonly dirs: readonly CompactedDirNode[]
	readonly files: readonly TreeFileEntry[]
	readonly ancestorsByFileIndex: ReadonlyMap<number, readonly string[]>
}

const createDirNode = (name: string, path: string): MutableDirNode => ({
	name,
	path,
	dirs: new Map(),
	files: [],
})

const compareNames = (left: string, right: string) => left.localeCompare(right, undefined, { sensitivity: "base" })

const compactDir = (node: MutableDirNode): CompactedDirNode => {
	let current = node
	let label = node.name
	while (current.files.length === 0 && current.dirs.size === 1) {
		const onlyChild = current.dirs.values().next().value!
		label = `${label}/${onlyChild.name}`
		current = onlyChild
	}
	const dirs = [...current.dirs.values()].map(compactDir).sort((a, b) => compareNames(a.label, b.label))
	const files = [...current.files].sort((a, b) => compareNames(a.label, b.label))
	let fileCount = files.length
	for (const child of dirs) fileCount += child.fileCount
	return { label, path: current.path, fileCount, dirs, files }
}

export const createDiffFileTree = (files: readonly DiffFilePatch[]): DiffFileTree => {
	const root = createDirNode("", "")

	for (const [index, file] of files.entries()) {
		const parts = file.name.split("/").filter((segment) => segment.length > 0)
		if (parts.length <= 1) {
			root.files.push({ file, index, label: parts[0] ?? file.name })
			continue
		}
		let cursor = root
		let currentPath = ""
		for (let i = 0; i < parts.length - 1; i++) {
			const segment = parts[i]!
			currentPath = currentPath ? `${currentPath}/${segment}` : segment
			let next = cursor.dirs.get(segment)
			if (!next) {
				next = createDirNode(segment, currentPath)
				cursor.dirs.set(segment, next)
			}
			cursor = next
		}
		cursor.files.push({ file, index, label: parts[parts.length - 1]! })
	}

	const dirs = [...root.dirs.values()].map(compactDir).sort((a, b) => compareNames(a.label, b.label))
	const rootFiles = [...root.files].sort((a, b) => compareNames(a.label, b.label))
	const ancestorsByFileIndex = new Map<number, readonly string[]>()

	const indexAncestors = (nodes: readonly CompactedDirNode[], nodeFiles: readonly TreeFileEntry[], ancestors: readonly string[]) => {
		for (const dir of nodes) indexAncestors(dir.dirs, dir.files, [...ancestors, dir.path])
		for (const entry of nodeFiles) ancestorsByFileIndex.set(entry.index, ancestors)
	}
	indexAncestors(dirs, rootFiles, [])

	return { dirs, files: rootFiles, ancestorsByFileIndex }
}

export const flattenDiffFileTree = (tree: DiffFileTree, collapsedDirs: ReadonlySet<string> = new Set()): readonly DiffFileTreeRow[] => {
	const rows: DiffFileTreeRow[] = []
	const visit = (dirs: readonly CompactedDirNode[], files: readonly TreeFileEntry[], depth: number, ancestors: readonly string[]) => {
		for (const dir of dirs) {
			const collapsed = collapsedDirs.has(dir.path)
			rows.push({
				kind: "dir",
				path: dir.path,
				label: dir.label,
				depth,
				collapsed,
				fileCount: dir.fileCount,
			})
			if (!collapsed) visit(dir.dirs, dir.files, depth + 1, [...ancestors, dir.path])
		}
		for (const entry of files) {
			rows.push({
				kind: "file",
				file: entry.file,
				index: entry.index,
				label: entry.label,
				depth,
				ancestorPaths: ancestors,
			})
		}
	}
	visit(tree.dirs, tree.files, 0, [])
	return rows
}

export const buildDiffFileTree = (files: readonly DiffFilePatch[], collapsedDirs: ReadonlySet<string> = new Set()): readonly DiffFileTreeRow[] =>
	flattenDiffFileTree(createDiffFileTree(files), collapsedDirs)

export const orderDiffFilesInTreeOrder = (files: readonly DiffFilePatch[]): readonly DiffFilePatch[] => {
	if (files.length <= 1) return files
	const ordered: DiffFilePatch[] = []
	for (const row of buildDiffFileTree(files)) {
		if (row.kind === "file") ordered.push(row.file)
	}
	return ordered.length === files.length ? ordered : files
}

export const ancestorDirPathsForFile = (files: readonly DiffFilePatch[], fileIndex: number): readonly string[] =>
	createDiffFileTree(files).ancestorsByFileIndex.get(fileIndex) ?? []
