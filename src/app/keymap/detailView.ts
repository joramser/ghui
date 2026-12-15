import { context, type Scrollable, scrollCommands } from "@ghui/keymap"
import { backKeys } from "./helpers.js"

export interface DetailViewCtx extends Scrollable {
	readonly closeDetail: () => void
	readonly openDiff: () => void
	readonly openRuns: () => void
	readonly openComments: () => void
	readonly openLabels: () => void
	readonly refresh: () => void
	readonly openInBrowser: () => void
	readonly openInEditor: () => void
	readonly copyUrl: () => void
	readonly copyMetadata: () => void
}

const Detail = context<DetailViewCtx>()

export const detailViewKeymap = Detail(
	scrollCommands<DetailViewCtx>(),
	{ id: "detail.close", title: "Close detail", keys: [...backKeys, "return"], run: (s) => s.closeDetail() },
	{ id: "detail.diff", title: "Open diff", keys: ["d"], run: (s) => s.openDiff() },
	{ id: "detail.runs", title: "Open workflow runs", keys: ["a"], run: (s) => s.openRuns() },
	{ id: "detail.comments", title: "Open comments", keys: ["c"], run: (s) => s.openComments() },
	{ id: "detail.labels", title: "Manage labels", keys: ["t"], run: (s) => s.openLabels() },
	{ id: "detail.refresh", title: "Refresh", keys: ["r"], run: (s) => s.refresh() },
	{ id: "detail.open-browser", title: "Open in browser", keys: ["o"], run: (s) => s.openInBrowser() },
	{ id: "detail.open-editor", title: "Open in editor", keys: ["e"], run: (s) => s.openInEditor() },
	{ id: "detail.copy-url", title: "Copy URL", keys: ["y"], run: (s) => s.copyUrl() },
	{ id: "detail.copy-metadata", title: "Copy metadata", keys: ["shift+y"], run: (s) => s.copyMetadata() },
)
