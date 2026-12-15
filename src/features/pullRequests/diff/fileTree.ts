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

interface MutableDirNode {
	name: string
	path: string
	readonly dirs: Map<string, MutableDirNode>
	readonly files: Array<{ readonly file: DiffFilePatch; readonly index: number; readonly label: string }>
}

const createDirNode = (name: string, path: string): MutableDirNode => ({
	name,
	path,
	dirs: new Map(),
	files: [],
})

const compactDir = (node: MutableDirNode): MutableDirNode => {
	let current = node
	while (current.files.length === 0 && current.dirs.size === 1) {
		const onlyChild = current.dirs.values().next().value!
		current = {
			name: `${current.name}/${onlyChild.name}`,
			path: onlyChild.path,
			dirs: onlyChild.dirs,
			files: onlyChild.files,
		}
	}
	const compactedChildren = new Map<string, MutableDirNode>()
	for (const child of current.dirs.values()) {
		const next = compactDir(child)
		compactedChildren.set(next.name, next)
	}
	return { ...current, dirs: compactedChildren }
}

const countFiles = (node: MutableDirNode): number => {
	let count = node.files.length
	for (const child of node.dirs.values()) count += countFiles(child)
	return count
}

const compareNames = (left: string, right: string) => left.localeCompare(right, undefined, { sensitivity: "base" })

export const buildDiffFileTree = (files: readonly DiffFilePatch[], collapsedDirs: ReadonlySet<string> = new Set()): readonly DiffFileTreeRow[] => {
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

	const rows: DiffFileTreeRow[] = []
	const visit = (node: MutableDirNode, depth: number, ancestors: readonly string[]) => {
		const sortedDirs = [...node.dirs.values()].map(compactDir).sort((a, b) => compareNames(a.name, b.name))
		const sortedFiles = [...node.files].sort((a, b) => compareNames(a.label, b.label))

		for (const dir of sortedDirs) {
			const collapsed = collapsedDirs.has(dir.path)
			rows.push({
				kind: "dir",
				path: dir.path,
				label: dir.name,
				depth,
				collapsed,
				fileCount: countFiles(dir),
			})
			if (!collapsed) visit(dir, depth + 1, [...ancestors, dir.path])
		}

		for (const entry of sortedFiles) {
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

	visit(root, 0, [])
	return rows
}

export const ancestorDirPathsForFile = (files: readonly DiffFilePatch[], fileIndex: number): readonly string[] => {
	const allRows = buildDiffFileTree(files)
	const match = allRows.find((row) => row.kind === "file" && row.index === fileIndex)
	return match?.kind === "file" ? match.ancestorPaths : []
}
