import { colors } from "../../../preferences/colors.js"
import type { DiffFileStatus } from "./diff.js"

export interface FileIcon {
	readonly glyph: string
	readonly color: string
}

const folderOpenGlyph = "\uf07c"
const folderClosedGlyph = "\uf07b"
const defaultFileGlyph = "\uf15b"

export const folderIcon = (collapsed: boolean): FileIcon => ({
	glyph: collapsed ? folderClosedGlyph : folderOpenGlyph,
	color: colors.muted,
})

export const diffFileStatusColor = (status: DiffFileStatus): string => {
	switch (status) {
		case "A":
			return colors.status.passing
		case "D":
			return colors.status.failing
		case "R":
			return colors.status.review
		default:
			return colors.status.pending
	}
}

const iconByExtension = (ext: string): FileIcon | null => {
	switch (ext) {
		case "ts":
		case "mts":
		case "cts":
			return { glyph: "\ue628", color: colors.accent }
		case "tsx":
		case "jsx":
			return { glyph: "\ue7ba", color: colors.link }
		case "js":
		case "mjs":
		case "cjs":
			return { glyph: "\ue74e", color: colors.status.pending }
		case "py":
		case "pyi":
			return { glyph: "\ue73c", color: colors.status.pending }
		case "rs":
			return { glyph: "\ue7a8", color: colors.count }
		case "go":
			return { glyph: "\ue627", color: colors.link }
		case "json":
		case "jsonc":
			return { glyph: "\ue60b", color: colors.status.pending }
		case "yaml":
		case "yml":
			return { glyph: "\ue6a8", color: colors.inlineCode }
		case "toml":
		case "ini":
		case "cfg":
		case "conf":
			return { glyph: "\ue615", color: colors.muted }
		case "md":
		case "markdown":
		case "mdx":
			return { glyph: "\uf48a", color: colors.link }
		case "sh":
		case "bash":
		case "zsh":
		case "ksh":
		case "fish":
			return { glyph: "\ue795", color: colors.status.passing }
		case "css":
		case "scss":
		case "sass":
		case "less":
			return { glyph: "\ue749", color: colors.inlineCode }
		case "html":
		case "htm":
			return { glyph: "\ue736", color: colors.count }
		case "svg":
		case "xml":
			return { glyph: "\uf1c9", color: colors.count }
		case "sql":
			return { glyph: "\ue706", color: colors.status.review }
		case "c":
		case "h":
			return { glyph: "\ue61e", color: colors.accent }
		case "cpp":
		case "cc":
		case "cxx":
		case "hpp":
			return { glyph: "\ue61d", color: colors.accent }
		case "java":
			return { glyph: "\ue738", color: colors.status.failing }
		case "rb":
			return { glyph: "\ue791", color: colors.status.failing }
		case "zig":
			return { glyph: "\ue6a9", color: colors.status.pending }
		case "swift":
			return { glyph: "\ue755", color: colors.count }
		case "kt":
		case "kts":
			return { glyph: "\ue634", color: colors.inlineCode }
		case "lua":
			return { glyph: "\ue620", color: colors.accent }
		case "graphql":
		case "gql":
			return { glyph: "\ue662", color: colors.inlineCode }
		case "nix":
			return { glyph: "\uf313", color: colors.link }
		case "tf":
		case "hcl":
			return { glyph: "\ue69a", color: colors.inlineCode }
		case "diff":
		case "patch":
			return { glyph: "\uf440", color: colors.status.passing }
		case "lock":
		case "lockb":
			return { glyph: "\uf023", color: colors.muted }
		case "png":
		case "jpg":
		case "jpeg":
		case "gif":
		case "webp":
		case "ico":
			return { glyph: "\uf1c5", color: colors.inlineCode }
		default:
			return null
	}
}

export const fileIconForPath = (path: string): FileIcon => {
	const name = path.split("/").at(-1)?.toLowerCase() ?? ""
	if (/^(dockerfile|containerfile)(\.|$)/.test(name) || name.endsWith(".dockerfile")) return { glyph: "\uf308", color: colors.accent }
	if (name === "makefile" || name === "gnumakefile") return { glyph: "\ue673", color: colors.count }
	if (name === "package.json" || name === "package-lock.json") return { glyph: "\ue718", color: colors.status.passing }
	if (name === "cargo.toml" || name === "cargo.lock") return { glyph: "\ue7a8", color: colors.count }
	if (name === "go.mod" || name === "go.sum") return { glyph: "\ue627", color: colors.link }
	if (name === "pyproject.toml" || name === "requirements.txt") return { glyph: "\ue73c", color: colors.status.pending }
	if (name === ".gitignore" || name === ".gitattributes" || name === ".gitmodules") return { glyph: "\ue702", color: colors.status.failing }
	if (/^\.env(\.|$)/.test(name)) return { glyph: "\uf023", color: colors.status.pending }
	if (/^\.(bash(rc|_profile|_login|_logout)|zsh(rc|env|profile|login|logout)|kshrc|profile)$/.test(name)) return { glyph: "\ue795", color: colors.status.passing }
	if (name.startsWith("license")) return { glyph: "\uf2c2", color: colors.status.pending }

	const dot = name.lastIndexOf(".")
	if (dot > 0) {
		const matched = iconByExtension(name.slice(dot + 1))
		if (matched) return matched
	}
	return { glyph: defaultFileGlyph, color: colors.muted }
}
