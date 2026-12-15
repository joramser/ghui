import { context } from "@ghui/keymap"
import { backKeys, countedVerticalBindings } from "./helpers.ts"
import type { WorkspaceTab } from "../workspace/tabs.ts"

export interface ListNavCtx {
	readonly halfPage: number
	readonly visibleCount: number
	readonly hasFilter: boolean
	readonly surfaces: readonly WorkspaceTab[]
	readonly canScrollDetailPreview: boolean
	readonly canDequeueSelected: boolean
	readonly runCommandById: (id: string) => void
	readonly openSelection: () => void
	readonly switchQueueMode: (delta: 1 | -1) => void
	readonly switchWorkspaceSurface: (surface: WorkspaceTab) => void
	readonly cycleWorkspaceSurface: (delta: 1 | -1) => void
	readonly scrollDetailPreviewBy: (delta: number) => void
	readonly scrollDetailPreviewTo: (line: number) => void
	readonly clearFilter: () => void
	readonly stepSelected: (delta: number) => void
	readonly stepSelectedUp: (count?: number) => void
	readonly stepSelectedDown: (count?: number) => void
	readonly stepSelectedUpWrap: () => void
	readonly stepSelectedDownWithLoadMore: () => void
	readonly moveSelectedToPreviousGroup: () => void
	readonly moveSelectedToNextGroup: () => void
	readonly setSelected: (index: number) => void
}

const List = context<ListNavCtx>()
const itemSelected = (s: ListNavCtx) => (s.visibleCount > 0 ? true : "No item selected.")
const surfaceAt = (s: ListNavCtx, index: number) => s.surfaces[index] ?? null
export const listNavKeymap = List(
	// Single-key command shortcuts (delegate to existing AppCommand registry)
	{ id: "workspace.first", title: "First tab", keys: ["1"], run: (s) => (surfaceAt(s, 0) ? s.switchWorkspaceSurface(surfaceAt(s, 0)!) : undefined) },
	{ id: "workspace.second", title: "Second tab", keys: ["2"], run: (s) => (surfaceAt(s, 1) ? s.switchWorkspaceSurface(surfaceAt(s, 1)!) : undefined) },
	{ id: "workspace.third", title: "Third tab", keys: ["3"], run: (s) => (surfaceAt(s, 2) ? s.switchWorkspaceSurface(surfaceAt(s, 2)!) : undefined) },
	{ id: "workspace.next-tab", title: "Next tab", keys: ["right", "l"], run: (s) => s.cycleWorkspaceSurface(1) },
	{ id: "workspace.prev-tab", title: "Previous tab", keys: ["left", "h"], run: (s) => s.cycleWorkspaceSurface(-1) },
	{ id: "list.inbox", title: "Assigned to me", keys: ["g i"], run: (s) => s.runCommandById("view.assigned") },
	{ id: "list.mine", title: "My pull requests", keys: ["g m"], run: (s) => s.runCommandById("view.authored") },
	{ id: "list.merge-queue", title: "Merge queue", keys: ["g q"], run: (s) => s.runCommandById("view.mergeQueue") },
	{ id: "list.filter", title: "Filter", keys: ["/"], run: (s) => s.runCommandById("filter.open") },
	{ id: "list.refresh", title: "Refresh", keys: ["r"], run: (s) => s.runCommandById("pull.refresh") },
	{ id: "list.diff", title: "Open diff", keys: ["d"], run: (s) => s.runCommandById("diff.open") },
	{ id: "list.runs", title: "Open workflow runs", keys: ["a"], run: (s) => s.runCommandById("runs.open") },
	{ id: "list.comments", title: "Open comments", keys: ["c"], enabled: itemSelected, run: (s) => s.runCommandById("comments.open") },
	{ id: "list.labels", title: "Manage labels", keys: ["t"], enabled: itemSelected, run: (s) => s.runCommandById("pull.labels") },
	{ id: "list.dequeue", title: "Remove from merge queue", keys: ["x"], when: (s) => s.canDequeueSelected, run: (s) => s.runCommandById("pull.dequeue") },
	{ id: "list.open-browser", title: "Open in browser", keys: ["o"], run: (s) => s.runCommandById("pull.open-browser") },
	{ id: "list.open-editor", title: "Open in editor", keys: ["e"], run: (s) => s.runCommandById("pull.open-editor") },
	{ id: "list.copy-url", title: "Copy URL", keys: ["y"], run: (s) => s.runCommandById("pull.copy-url") },
	{ id: "list.copy-metadata", title: "Copy metadata", keys: ["shift+y"], run: (s) => s.runCommandById("pull.copy-metadata") },
	{ id: "list.detail.open", title: "Open selected", keys: ["return"], enabled: itemSelected, run: (s) => s.openSelection() },

	{
		id: "workspace.escape",
		title: "Clear filter",
		keys: [...backKeys],
		enabled: (s) => (s.hasFilter ? true : "No filter is active."),
		run: (s) => s.clearFilter(),
	},

	// Wide-layout detail preview scroll
	{
		id: "list.preview.top",
		title: "Detail preview top",
		keys: ["home"],
		enabled: (s) => (s.canScrollDetailPreview ? true : "Detail preview not visible."),
		run: (s) => s.scrollDetailPreviewTo(0),
	},
	{
		id: "list.preview.bottom",
		title: "Detail preview bottom",
		keys: ["end"],
		enabled: (s) => (s.canScrollDetailPreview ? true : "Detail preview not visible."),
		run: (s) => s.scrollDetailPreviewTo(Number.MAX_SAFE_INTEGER),
	},
	{
		id: "list.preview.half-up",
		title: "Detail preview ½ up",
		keys: ["pageup"],
		enabled: (s) => (s.canScrollDetailPreview ? true : "Detail preview not visible."),
		run: (s) => s.scrollDetailPreviewBy(-s.halfPage),
	},
	{
		id: "list.preview.half-down",
		title: "Detail preview ½ down",
		keys: ["pagedown"],
		enabled: (s) => (s.canScrollDetailPreview ? true : "Detail preview not visible."),
		run: (s) => s.scrollDetailPreviewBy(s.halfPage),
	},

	// Group jumps
	{
		id: "list.group-prev",
		title: "Previous group",
		keys: ["[", "meta+up", "meta+k", "shift+k"],
		run: (s) => s.moveSelectedToPreviousGroup(),
	},
	{
		id: "list.group-next",
		title: "Next group",
		keys: ["]", "meta+down", "meta+j", "shift+j"],
		run: (s) => s.moveSelectedToNextGroup(),
	},

	// Half-page steps
	{ id: "list.half-up", title: "Half page up", keys: ["ctrl+u"], run: (s) => s.stepSelected(-s.halfPage) },
	{ id: "list.half-down", title: "Half page down", keys: ["ctrl+d"], run: (s) => s.stepSelected(s.halfPage) },

	// Vim count prefixes
	...countedVerticalBindings<ListNavCtx>((s, delta) => {
		if (delta < 0) s.stepSelectedUp(-delta)
		else s.stepSelectedDown(delta)
	}),

	// Single-step (with wrap up, load-more on down)
	{ id: "list.up", title: "Up", keys: ["up", "k"], run: (s) => s.stepSelectedUpWrap() },
	{ id: "list.down", title: "Down", keys: ["down", "j"], run: (s) => s.stepSelectedDownWithLoadMore() },

	// Top / bottom
	{ id: "list.top", title: "Top", keys: ["g g"], run: (s) => s.setSelected(0) },
	{
		id: "list.bottom",
		title: "Bottom",
		keys: ["shift+g"],
		run: (s) => s.setSelected(s.visibleCount === 0 ? 0 : s.visibleCount - 1),
	},
)
