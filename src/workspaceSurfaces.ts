import type { PullRequestView } from "./pullRequestViews.js"
import type { PullRequestUserQueueMode } from "./domain.js"

export const workspaceTabs = ["authored", "assigned"] as const satisfies readonly PullRequestUserQueueMode[]
export type WorkspaceTab = (typeof workspaceTabs)[number]

export const workspaceTabLabels: Record<WorkspaceTab, string> = {
	authored: "MY PRs",
	assigned: "ASSIGNED",
}

export const pullRequestTab = (view: PullRequestView): WorkspaceTab => view.mode

export const nextWorkspaceTab = (tab: WorkspaceTab, delta: 1 | -1, tabs: readonly WorkspaceTab[] = workspaceTabs): WorkspaceTab => {
	const index = tabs.indexOf(tab)
	if (index < 0) return delta === 1 ? tabs[0]! : tabs[tabs.length - 1]!
	const next = (index + delta + tabs.length) % tabs.length
	return tabs[next]!
}
