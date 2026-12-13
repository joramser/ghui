import type { ViewMode } from "./viewMode.js"
import type { RefObject } from "react"
import type * as Atom from "effect/reactivity/Atom"
import { devLog } from "../../devLog.js"
import type { PullRequestItem } from "../../features/pullRequests/model/domain.js"
import { type PullRequestView, nextView, viewCacheKey, viewEquals } from "../../features/pullRequests/model/pullRequestViews.js"
import { type WorkspaceTab, pullRequestTab, nextWorkspaceTab } from "./tabs.js"
import { queueSelectionAtom } from "../../features/pullRequests/atoms.js"

interface AtomRegistryShape {
	get<T>(atom: Atom.Atom<T>): T
}

export interface UseWorkspaceNavigationInput {
	readonly registry: AtomRegistryShape
	readonly activeView: PullRequestView
	readonly activeViews: readonly PullRequestView[]
	readonly currentQueueCacheKey: string
	readonly selectedIndex: number
	readonly setSelectedIndex: (next: number) => void
	readonly setQueueSelection: (next: (prev: Partial<Record<string, number>>) => Partial<Record<string, number>>) => void
	readonly setActiveView: (next: PullRequestView) => void
	readonly setViewMode: (mode: ViewMode) => void
	readonly setDiffCommentRangeStartIndex: (next: number | null) => void
	readonly setFilterDraft: (next: string) => void
	readonly setFilterMode: (next: boolean) => void
	readonly setNotice: (next: string | null) => void
	readonly cancelRefreshToast: () => void
	readonly filterQuery: string
	readonly filterMode: boolean
	readonly setRecentlyCompletedPullRequests: (next: Record<string, PullRequestItem>) => void
	readonly workspaceTabSurfaces: readonly WorkspaceTab[]
	readonly refreshGenerationRef: RefObject<number>
	readonly resetHydration: () => void
	readonly resetLoadingMore: () => void
}

export interface WorkspaceNavigation {
	readonly switchViewTo: (view: PullRequestView) => void
	readonly switchQueueMode: (delta: 1 | -1) => void
	readonly switchWorkspaceSurface: (surface: WorkspaceTab) => void
	readonly cycleWorkspaceSurface: (delta: 1 | -1) => void
}

export const useWorkspaceNavigation = (input: UseWorkspaceNavigationInput): WorkspaceNavigation => {
	const {
		registry,
		activeView,
		activeViews,
		currentQueueCacheKey,
		selectedIndex,
		setSelectedIndex,
		setQueueSelection,
		setActiveView,
		setViewMode,
		setDiffCommentRangeStartIndex,
		setFilterDraft,
		setFilterMode,
		setNotice,
		cancelRefreshToast,
		filterQuery,
		filterMode,
		setRecentlyCompletedPullRequests,
		workspaceTabSurfaces,
		refreshGenerationRef,
		resetHydration,
		resetLoadingMore,
	} = input

	const switchViewTo = (view: PullRequestView) => {
		devLog("switchViewTo:enter", { from: activeView, to: view, equal: viewEquals(view, activeView) })
		setViewMode("list")
		setFilterMode(false)
		if (viewEquals(view, activeView)) return
		refreshGenerationRef.current += 1
		if (!filterMode && filterQuery.length === 0) setQueueSelection((current) => ({ ...current, [currentQueueCacheKey]: selectedIndex }))
		setActiveView(view)
		setSelectedIndex(registry.get(queueSelectionAtom)[viewCacheKey(view)] ?? 0)
		setRecentlyCompletedPullRequests({})
		resetHydration()
		resetLoadingMore()
		setDiffCommentRangeStartIndex(null)
		setFilterDraft(filterQuery)
		setNotice(null)
		cancelRefreshToast()
	}

	const switchQueueMode = (delta: 1 | -1) => switchViewTo(nextView(activeView, activeViews, delta))

	const switchWorkspaceSurface = (tab: WorkspaceTab) => {
		switchViewTo({ _tag: "Queue", mode: tab, repository: null })
	}

	const cycleWorkspaceSurface = (delta: 1 | -1) => switchWorkspaceSurface(nextWorkspaceTab(pullRequestTab(activeView), delta, workspaceTabSurfaces))

	return {
		switchViewTo,
		switchQueueMode,
		switchWorkspaceSurface,
		cycleWorkspaceSurface,
	}
}
