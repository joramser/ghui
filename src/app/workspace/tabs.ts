import type { PullRequestView } from "../../features/pullRequests/model/pullRequestViews.js"
import { pullRequestQueueModes } from "../../features/pullRequests/model/domain.js"

export const workspaceTabs = pullRequestQueueModes
export type WorkspaceTab = (typeof workspaceTabs)[number]

export const workspaceTabLabels: Record<WorkspaceTab, string> = {
	authored: "MY PRs",
	assigned: "ASSIGNED",
	mergeQueue: "MERGE QUEUE",
}

export const pullRequestTab = (view: PullRequestView): WorkspaceTab => view.mode

export const nextWorkspaceTab = (tab: WorkspaceTab, delta: 1 | -1, tabs: readonly WorkspaceTab[] = workspaceTabs): WorkspaceTab => {
	const index = tabs.indexOf(tab)
	if (index < 0) return delta === 1 ? tabs[0]! : tabs[tabs.length - 1]!
	const next = (index + delta + tabs.length) % tabs.length
	return tabs[next]!
}
