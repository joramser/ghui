import type { PullRequestView } from "./pullRequestViews.js"
import type { PullRequestUserQueueMode } from "./domain.js"

export const repositoryWorkspaceSurfaces = ["pullRequests"] as const
export const userWorkspaceSurfaces = ["repos", "pullRequests"] as const
export const workspaceSurfaces = userWorkspaceSurfaces

export type WorkspaceSurface = (typeof workspaceSurfaces)[number] | "issues"

export const workspaceSurfaceLabels: Record<WorkspaceSurface, string> = {
	repos: "REPOS",
	pullRequests: "PULL REQUESTS",
	issues: "ISSUES",
}

// PR queues share the same list, detail pane and keyboard context.
export type WorkspaceTab = WorkspaceSurface | PullRequestUserQueueMode
export const workspaceTabLabels: Record<WorkspaceTab, string> = {
	...workspaceSurfaceLabels,
	authored: "MY PRs",
	assigned: "ASSIGNED",
	review: "REVIEW REQUESTED",
	mentioned: "MENTIONED",
}
export const pullRequestTab = (view: PullRequestView): WorkspaceTab => (view._tag === "Repository" ? "pullRequests" : view.mode)
export const workspaceTabs = ["authored", "assigned"] as const satisfies readonly PullRequestUserQueueMode[]
export const isInboxTab = (tab: WorkspaceTab): tab is (typeof workspaceTabs)[number] => workspaceTabs.some((mode) => mode === tab)

export const nextWorkspaceSurface = (surface: WorkspaceTab, delta: 1 | -1, surfaces: readonly WorkspaceTab[]): WorkspaceTab => {
	const index = surfaces.indexOf(surface)
	if (index < 0) return delta === 1 ? surfaces[0]! : surfaces[surfaces.length - 1]!
	const next = (index + delta + surfaces.length) % surfaces.length
	return surfaces[next]!
}
