import { RegistryContext, useAtom, useAtomMount, useAtomRefresh, useAtomSet, useAtomValue } from "@effect/atom-react"
import type { ScrollBoxRenderable } from "@opentui/core"
import * as AsyncResult from "effect/reactivity/AsyncResult"
import { Cause } from "effect"
import { type MutableRefObject, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef } from "react"
import type { LoadStatus, PullRequestItem } from "../../domain.js"
import { errorMessage } from "../../errors.js"
import { type PullRequestView, viewCacheKey } from "../../pullRequestViews.js"
import { type PullRequestLoad } from "../../pullRequestLoad.js"
import { useDetailHydration, type DetailHydrationState } from "../../ui/pullRequests/useDetailHydration.js"
import { useLoadMore } from "../../ui/pullRequests/useLoadMore.js"
import { useRefreshCompletionToast } from "../../ui/pullRequests/useRefreshCompletionToast.js"
import { useFocusReturnRefresh } from "../../hooks/useFocusReturnRefresh.js"
import { usePullRequestRefresh } from "../../hooks/usePullRequestRefresh.js"
import { RetryProgress } from "../../ui/FooterHints.js"
import { pullRequestCommentsAtom, pullRequestCommentsLoadedAtom } from "../../ui/comments/atoms.js"
import { noticeAtom } from "../../ui/notice/atoms.js"
import { effectiveFilterQueryAtom } from "../../ui/filter/atoms.js"
import {
	activeViewAtom,
	activeViewsAtom,
	displayedPullRequestsAtom,
	groupStartsAtom,
	hasMorePullRequestsAtom,
	loadMoreRowSelectedAtom,
	loadedPullRequestCountAtom,
	prefetchPullRequestTabsAtom,
	pullRequestQueueFor,
	pullRequestOverridesAtom,
	pullRequestLoadMoreSlotAvailableAtom,
	pullRequestsAtom,
	queueLoadCacheAtom,
	recentlyCompletedPullRequestsAtom,
	resolveLoad,
	retryProgressFor,
	selectedPullRequestAtom,
	visibleGroupsAtom,
	visiblePullRequestsAtom,
} from "../../ui/pullRequests/atoms.js"
import { buildPullRequestListRows, pullRequestListRowIndex, type PullRequestGroups, type PullRequestListRow } from "../../ui/PullRequestList.js"
import { useScrollFollowSelected } from "../../ui/useScrollFollowSelected.js"
import { useScrollPersistence } from "../../ui/useScrollPersistence.js"
import type { WorkspaceTabCounts } from "../../ui/WorkspaceTabs.js"
import { pullRequestTab, isInboxTab } from "../../workspaceSurfaces.js"
import { AUTO_REFRESH_JITTER_MS, FOCUS_RETURN_REFRESH_MIN_MS, FOCUSED_IDLE_REFRESH_MS } from "../../workspace/placeholders.js"
import { selectedRepositoryAtom } from "../../workspace/atoms.js"

type SetState<T> = (next: T | ((prev: T) => T)) => void

// Structural type for the bits of the OpenTUI renderer that
// `useFocusReturnRefresh` needs — keeps the Surface decoupled from the
// concrete `Renderer` class.
interface RendererFocusEvents {
	on: (event: "focus" | "blur", handler: () => void) => void
	off: (event: "focus" | "blur", handler: () => void) => void
}

export interface UsePullRequestSurfaceInput {
	readonly renderer: RendererFocusEvents
	readonly refreshGenerationRef: MutableRefObject<number>
	readonly username: string | null
	readonly selectedIndex: number
	readonly setSelectedIndex: SetState<number>
	readonly setQueueSelection: SetState<Partial<Record<string, number>>>
	readonly visibleFilterText: string
	readonly listVisible: boolean
	readonly flashNotice: (message: string) => void
	readonly prListScrollRef: MutableRefObject<ScrollBoxRenderable | null>
	readonly prListScrollPersistedRef: MutableRefObject<number>
}

export interface PullRequestSurfaceShell {
	readonly isFullscreen: boolean
	// Async result + derived status
	readonly pullRequestResult: AsyncResult.AsyncResult<unknown, unknown>
	readonly pullRequestStatus: LoadStatus
	readonly pullRequestError: string | null
	readonly pullRequestFetchInFlight: boolean
	readonly isInitialLoading: (startupLoadComplete: boolean) => boolean
	// View + pagination state
	readonly activeView: PullRequestView
	readonly setActiveView: (next: PullRequestView) => void
	readonly activeViews: readonly PullRequestView[]
	readonly currentQueueCacheKey: string
	readonly pullRequestLoad: PullRequestLoad | null
	readonly setQueueLoadCache: SetState<Partial<Record<string, PullRequestLoad>>>
	readonly loadedPullRequestCount: number
	readonly workspaceTabCounts: WorkspaceTabCounts
	readonly loadMoreRowSelected: boolean
	readonly loadMoreSlotAvailable: boolean
	// PR list + selection
	readonly pullRequests: readonly PullRequestItem[]
	readonly visiblePullRequests: readonly PullRequestItem[]
	readonly visibleGroups: PullRequestGroups
	readonly groupStarts: readonly number[]
	readonly selectedPullRequest: PullRequestItem | null
	readonly selectedRepository: string | null
	readonly pullRequestActiveFilterLabel: string | null
	readonly compactPullRequestRows: boolean
	readonly pullRequestListRows: readonly PullRequestListRow[]
	readonly selectedPullRequestRowIndex: number | null
	// Atom setters re-exposed for App-shell-level consumers (modals, mutations,
	// workspace navigation). Will dissolve once those consumers read atoms
	// directly via the command registry (step 5).
	readonly setPullRequestOverrides: SetState<Readonly<Record<string, PullRequestItem>>>
	readonly setRecentlyCompletedPullRequests: SetState<Readonly<Record<string, PullRequestItem>>>
	readonly retryProgress: RetryProgress
	// Load-more + refresh subsystems
	readonly loadMorePullRequests: () => boolean
	readonly isLoadingMorePullRequests: boolean
	readonly resetLoadingMore: () => void
	readonly armRefreshToast: (message: string) => void
	readonly cancelRefreshToast: () => void
	readonly refreshPullRequests: (message?: string, options?: { readonly resetTransientState?: boolean }) => void
	readonly detailHydrationState: Record<string, DetailHydrationState>
	readonly resetHydration: () => void
	// Selection helper used by link navigation + comment view jump
	readonly selectPullRequestByUrl: (url: string) => void
}

// PR Surface shell — step 4a. Owns the PR data layer:
//   • PR atom reads (queue, list, status, selection, repository).
//   • `useLoadMore` + `useDetailHydration` + the refresh subsystem
//     (`useFocusReturnRefresh` + `useRefreshCompletionToast` +
//     `usePullRequestRefresh`).
//   • PR list-row build, the row-index lookup that drives the scroll-follow
//     effect, and the scroll persistence wiring for the PR list.
//
// Refs that gate the refresh state machine
// (`lastPullRequestRefreshAtRef`, `pullRequestStatusRef`,
// `refreshPullRequestsRef`, `maybeRefreshPullRequestsRef`) live here because
// they're only read/written by the four refresh hooks above.
//
// The shell exposes its setters (overrides, recently-completed) so App-shell
// can wire them into `useItemMutations` and `useWorkspaceNavigation` during
// the transition. Once commands read atoms directly (step 5) the setters
// stop crossing the boundary.
export const usePullRequestSurface = (input: UsePullRequestSurfaceInput): PullRequestSurfaceShell => {
	const {
		renderer,
		refreshGenerationRef,
		username,
		selectedIndex,
		setSelectedIndex,
		setQueueSelection,
		visibleFilterText,
		listVisible,
		flashNotice,
		prListScrollRef,
		prListScrollPersistedRef,
	} = input
	const registry = useContext(RegistryContext)

	// Refresh refs — Surface-internal; passed to refresh sub-hooks below.
	const lastPullRequestRefreshAtRef = useRef(0)
	const pullRequestStatusRef = useRef<LoadStatus>("loading")
	const refreshPullRequestsRef = useRef<(message?: string, options?: { readonly resetTransientState?: boolean }) => void>(() => {})
	const maybeRefreshPullRequestsRef = useRef<(minimumAgeMs: number) => void>(() => {})

	// PR atom reads.
	// The queue atom tracks `activeViewAtom`; both home tabs share their
	// requests with the corresponding count in the tab strip.
	const [activeView, setActiveView] = useAtom(activeViewAtom)
	const pullRequestResult = useAtomValue(pullRequestsAtom)
	useAtomMount(prefetchPullRequestTabsAtom)
	const refreshCurrentPullRequestsAtom = useAtomRefresh(pullRequestQueueFor(activeView))
	const refreshPullRequestsAtom = useCallback(() => {
		if (registry.get(pullRequestsAtom).waiting) return
		refreshCurrentPullRequestsAtom()
	}, [registry, refreshCurrentPullRequestsAtom])
	// Counts keep inactive tabs mounted. Revalidate an old page on return.
	useEffect(() => {
		const queue = pullRequestQueueFor(activeView)
		const result = registry.get(queue)
		if (result.waiting) return
		if (AsyncResult.isFailure(result) || (AsyncResult.isSuccess(result) && result.value.fetchedAt && Date.now() - result.value.fetchedAt.getTime() >= FOCUS_RETURN_REFRESH_MIN_MS))
			registry.refresh(queue)
	}, [activeView, registry])
	const queueLoadCache = useAtomValue(queueLoadCacheAtom)
	const setQueueLoadCache = useAtomSet(queueLoadCacheAtom)
	const setPullRequestOverrides = useAtomSet(pullRequestOverridesAtom)
	const setRecentlyCompletedPullRequests = useAtomSet(recentlyCompletedPullRequestsAtom)
	const setPullRequestComments = useAtomSet(pullRequestCommentsAtom)
	const setPullRequestCommentsLoaded = useAtomSet(pullRequestCommentsLoadedAtom)
	const setNotice = useAtomSet(noticeAtom)
	const retryProgress = useAtomValue(retryProgressFor(activeView))

	const pullRequestLoad = useMemo(() => resolveLoad(activeView, queueLoadCache, pullRequestResult), [activeView, queueLoadCache, pullRequestResult])
	const pullRequests = useAtomValue(displayedPullRequestsAtom)
	const pullRequestStatus: LoadStatus =
		pullRequestResult.waiting && pullRequestLoad === null ? "loading" : AsyncResult.isFailure(pullRequestResult) && pullRequestLoad === null ? "error" : "ready"
	const pullRequestFetchInFlight = pullRequestResult.waiting
	const selectedRepository = useAtomValue(selectedRepositoryAtom)
	const pullRequestAuthorFilterActive = selectedRepository !== null && activeView._tag === "Queue" && activeView.mode === "authored"
	const pullRequestActiveFilterLabel = pullRequestAuthorFilterActive ? "author:@me" : null
	const compactPullRequestRows = activeView._tag === "Queue" && activeView.mode !== "mentioned"
	const pullRequestError = AsyncResult.isFailure(pullRequestResult) ? errorMessage(Cause.squash(pullRequestResult.cause)) : null

	const visibleGroups = useAtomValue(visibleGroupsAtom)
	const visiblePullRequests = useAtomValue(visiblePullRequestsAtom)
	const selectedPullRequest = useAtomValue(selectedPullRequestAtom)
	const filterActive = useAtomValue(effectiveFilterQueryAtom).length > 0
	const activeViews = useAtomValue(activeViewsAtom)
	const currentQueueCacheKey = viewCacheKey(activeView)
	const loadedPullRequestCount = useAtomValue(loadedPullRequestCountAtom)
	const hasMorePullRequests = useAtomValue(hasMorePullRequestsAtom)
	const workspaceTabCounts: WorkspaceTabCounts = {}
	for (const view of activeViews) {
		const tab = pullRequestTab(view)
		if (!isInboxTab(tab)) continue
		const key = viewCacheKey(view)
		const active = key === currentQueueCacheKey
		const load = active ? pullRequestLoad : queueLoadCache[key]
		if (!load) {
			workspaceTabCounts[tab] = "–"
			continue
		}
		const count = active ? visiblePullRequests.length : load.data.length
		workspaceTabCounts[tab] = load.hasNextPage ? `${count}+` : count
	}
	const loadMoreRowSelected = useAtomValue(loadMoreRowSelectedAtom)
	const loadMoreSlotAvailable = useAtomValue(pullRequestLoadMoreSlotAvailableAtom)
	const groupStarts = useAtomValue(groupStartsAtom)
	const selectedUrlRef = useRef<{ readonly cacheKey: string; readonly url: string } | null>(null)
	const previousSelectionStateRef = useRef({ cacheKey: currentQueueCacheKey, visiblePullRequests, filterActive })

	useLayoutEffect(() => {
		const previous = previousSelectionStateRef.current
		const listChanged = previous.cacheKey !== currentQueueCacheKey || previous.visiblePullRequests !== visiblePullRequests
		const filterEnded = previous.cacheKey === currentQueueCacheKey && previous.filterActive && !filterActive
		const rememberedUrl = selectedUrlRef.current?.cacheKey === currentQueueCacheKey ? selectedUrlRef.current.url : null
		if (!filterActive && rememberedUrl && (listChanged || filterEnded)) {
			const rememberedIndex = visiblePullRequests.findIndex((pullRequest) => pullRequest.url === rememberedUrl)
			if (rememberedIndex >= 0 && rememberedIndex !== selectedIndex) {
				setSelectedIndex(rememberedIndex)
				previousSelectionStateRef.current = { cacheKey: currentQueueCacheKey, visiblePullRequests, filterActive }
				return
			}
		}
		if (!filterActive && selectedPullRequest) selectedUrlRef.current = { cacheKey: currentQueueCacheKey, url: selectedPullRequest.url }
		previousSelectionStateRef.current = { cacheKey: currentQueueCacheKey, visiblePullRequests, filterActive }
	}, [currentQueueCacheKey, filterActive, selectedIndex, selectedPullRequest, setSelectedIndex, visiblePullRequests])

	pullRequestStatusRef.current = pullRequestStatus

	const { loadMorePullRequests, isLoadingMorePullRequests, resetLoadingMore } = useLoadMore({
		activeView,
		currentQueueCacheKey,
		pullRequestLoad,
		hasMorePullRequests,
		pullRequestFetchInFlight,
		username,
		refreshGenerationRef,
		flashNotice,
		setQueueLoadCache,
	})

	const pullRequestListRows = useMemo(
		() =>
			buildPullRequestListRows({
				groups: visibleGroups,
				showTitle: false,
				showRepositoryGroups: selectedRepository === null || compactPullRequestRows,
				status: pullRequestStatus,
				error: pullRequestError,
				filterText: visibleFilterText,
				loadedCount: loadedPullRequestCount,
				hasMore: loadMoreSlotAvailable,
				isLoadingMore: isLoadingMorePullRequests,
				compact: compactPullRequestRows,
			}),
		[
			selectedRepository,
			visibleGroups,
			pullRequestStatus,
			pullRequestError,
			visibleFilterText,
			loadedPullRequestCount,
			loadMoreSlotAvailable,
			isLoadingMorePullRequests,
			compactPullRequestRows,
		],
	)
	const selectedPullRequestRowIndex = pullRequestListRowIndex(pullRequestListRows, selectedPullRequest?.url ?? null, loadMoreRowSelected)

	const { detailHydrationState, resetHydration } = useDetailHydration({
		selectedPullRequest,
		pullRequestStatus,
		visiblePullRequests,
		selectedIndex,
		currentQueueCacheKey,
		refreshGenerationRef,
		queueFetchedAtMs: pullRequestLoad?.fetchedAt?.getTime() ?? null,
		flashNotice,
	})

	const { terminalFocusedRef } = useFocusReturnRefresh({
		renderer,
		lastRefreshAtRef: lastPullRequestRefreshAtRef,
		refreshGeneration: pullRequestLoad?.fetchedAt?.getTime(),
		focusReturnMinMs: FOCUS_RETURN_REFRESH_MIN_MS,
		idleAfterMs: FOCUSED_IDLE_REFRESH_MS,
		jitterMs: AUTO_REFRESH_JITTER_MS,
		// Skip the focus-return refresh while a load-more is in flight. A
		// concurrent queue refetch would otherwise clobber the pagination
		// merge (the cache write order isn't deterministic), reverting a
		// freshly-loaded next page.
		onRefresh: (ms) => {
			if (isLoadingMorePullRequests) return
			maybeRefreshPullRequestsRef.current(ms)
		},
	})

	const { armRefreshToast, cancelRefreshToast } = useRefreshCompletionToast({
		pullRequestStatus,
		pullRequestError,
		fetchedAt: pullRequestLoad?.fetchedAt?.getTime(),
		pullRequestLoad,
		selectedPullRequest,
		lastPullRequestRefreshAtRef,
		flashNotice,
	})

	const { refreshPullRequests } = usePullRequestRefresh({
		pullRequestLoad,
		pullRequestFetchInFlight,
		isLoadingMorePullRequests,
		refreshGenerationRef,
		lastPullRequestRefreshAtRef,
		pullRequestStatusRef,
		terminalFocusedRef,
		maybeRefreshPullRequestsRef,
		refreshPullRequestsRef,
		resetHydration,
		resetLoadingMore,
		setPullRequestOverrides,
		setRecentlyCompletedPullRequests,
		setPullRequestComments,
		setPullRequestCommentsLoaded,
		setNotice,
		armRefreshToast,
		refreshPullRequestsAtom,
	})

	useScrollPersistence(prListScrollRef, prListScrollPersistedRef, listVisible)
	// Follow the selection again after a full-screen view unmounts the list.
	useScrollFollowSelected(prListScrollRef, listVisible ? selectedPullRequestRowIndex : null)

	const selectPullRequestByUrl = (url: string) => {
		const index = visiblePullRequests.findIndex((pullRequest) => pullRequest.url === url)
		if (index >= 0) {
			setSelectedIndex(index)
			setQueueSelection((current) => ({ ...current, [currentQueueCacheKey]: index }))
		}
	}

	// `isFullscreen` is provisionally `false` for the PR Surface here — the
	// detail/diff/comments full-view booleans still live in App-shell during
	// the transition. After step 4c (diff system collapse) and step 5
	// (atom-driven commands), this should derive from PR-Surface-owned
	// view-mode atoms.
	const isFullscreen = false

	return {
		isFullscreen,
		pullRequestResult,
		pullRequestStatus,
		pullRequestError,
		pullRequestFetchInFlight,
		isInitialLoading: (startupLoadComplete: boolean) => !startupLoadComplete && pullRequestStatus === "loading" && pullRequests.length === 0,
		activeView,
		setActiveView,
		activeViews,
		currentQueueCacheKey,
		pullRequestLoad,
		setQueueLoadCache,
		loadedPullRequestCount,
		workspaceTabCounts,
		loadMoreRowSelected,
		loadMoreSlotAvailable,
		pullRequests,
		visiblePullRequests,
		visibleGroups,
		groupStarts,
		selectedPullRequest,
		selectedRepository,
		pullRequestActiveFilterLabel,
		compactPullRequestRows,
		pullRequestListRows,
		selectedPullRequestRowIndex,
		setPullRequestOverrides,
		setRecentlyCompletedPullRequests,
		retryProgress,
		loadMorePullRequests,
		isLoadingMorePullRequests,
		resetLoadingMore,
		armRefreshToast,
		cancelRefreshToast,
		refreshPullRequests,
		detailHydrationState,
		resetHydration,
		selectPullRequestByUrl,
	}
}
