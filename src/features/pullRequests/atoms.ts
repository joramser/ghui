import { Effect } from "effect"
import * as AsyncResult from "effect/reactivity/AsyncResult"
import * as Atom from "effect/reactivity/Atom"
import { config } from "../../services/config.js"
import type { LoadStatus, PullRequestItem, PullRequestLabel, PullRequestMergeAction, PullRequestMergeMethod, RepositoryMergeMethods } from "./model/domain.js"
import { devLog } from "../../devLog.js"
import { type ItemListInput, searchQualifier } from "./model/query.js"
import { resolveItemLoad } from "../../item/load.js"
import { loadItemQueue } from "../../item/queue.js"
import { initialRetryProgress, retryItemQueueFirstPage, type RetryProgress } from "../../item/retry.js"
import { freshPullRequestLoad, mergePullRequestDetail } from "./model/pullRequestCache.js"
import { extractMergeQueueTargets } from "./model/mergeQueueTargets.js"
import type { PullRequestLoad } from "./model/pullRequestLoad.js"
import { activePullRequestViews, initialPullRequestView, type PullRequestView, viewCacheKey, viewToListInput } from "./model/pullRequestViews.js"
import { loadStoredMergeQueueRepos } from "../../preferences/themeStore.js"
import { CacheService } from "../../services/CacheService.js"
import { GitHubService } from "../../services/github/GitHubService.js"
import { githubRuntime, pullRequestPageSize } from "../../services/runtime.js"
import { effectiveFilterQueryAtom } from "./filter/atoms.js"
import { filterByScore, pullRequestFilterScore } from "./filter/scoring.js"
import { selectedIndexAtom } from "./selection.js"
import { groupAuthored, groupAssignments, groupMergeQueue } from "./presentation.js"
import { shouldRetryPullRequestQueueFetch } from "./retryPolicy.js"

// === UI cache atoms ===
export const labelCacheAtom = Atom.make<Record<string, readonly PullRequestLabel[]>>({}).pipe(Atom.keepAlive)
export const repoMergeMethodsCacheAtom = Atom.make<Record<string, RepositoryMergeMethods>>({}).pipe(Atom.keepAlive)
export const lastUsedMergeMethodAtom = Atom.make<Record<string, PullRequestMergeMethod>>({}).pipe(Atom.keepAlive)
export const pullRequestOverridesAtom = Atom.make<Record<string, PullRequestItem>>({}).pipe(Atom.keepAlive)
export const recentlyCompletedPullRequestsAtom = Atom.make<Record<string, PullRequestItem>>({}).pipe(Atom.keepAlive)

// === Atom-key helpers (shared with diff atoms) ===
export const pullRequestRevisionAtomKey = (pullRequest: PullRequestItem) => `${pullRequest.repository}\u0000${pullRequest.number}\u0000${pullRequest.headRefOid}`
export const parsePullRequestRevisionAtomKey = (key: string, label: string): { repository: string; number: number } => {
	const [repository, number] = key.split("\u0000")
	if (!repository || !number) throw new Error(`Invalid pull request ${label} key: ${key}`)
	return { repository, number: Number.parseInt(number, 10) }
}
export const pullRequestDetailKey = (pullRequest: PullRequestItem) => `${pullRequest.url}:${pullRequest.headRefOid}`

// === View / queue state atoms ===
export const retryProgressFor = Atom.family((_view: PullRequestView) => Atom.make<RetryProgress>(initialRetryProgress))
export const activeViewAtom = Atom.make<PullRequestView>(initialPullRequestView()).pipe(Atom.keepAlive)
export const queueLoadCacheAtom = Atom.make<Partial<Record<string, PullRequestLoad>>>({}).pipe(Atom.keepAlive)
export const queueSelectionAtom = Atom.make<Partial<Record<string, number>>>({}).pipe(Atom.keepAlive)

// === Data-fetching atoms ===
//

const AUTHORED_VIEW: PullRequestView = { _tag: "Queue", mode: "authored", repository: null }
const ASSIGNED_VIEW: PullRequestView = { _tag: "Queue", mode: "assigned", repository: null }
export const MERGE_QUEUE_VIEW: PullRequestView = { _tag: "Queue", mode: "mergeQueue", repository: null }

const loadPullRequestQueue = Effect.fnUntraced(function* (view: PullRequestView, isForeground: () => boolean, get: Atom.AtomContext) {
	const github = yield* GitHubService
	const cacheService = yield* CacheService
	const cacheKey = viewCacheKey(view)
	devLog("pullRequestsAtom:start", { view, cacheKey })
	const load = yield* loadItemQueue(view, queueLoadCacheAtom, {
		keyOfView: viewCacheKey,
		getAuthenticatedUser: github.getAuthenticatedUser(),
		readCachedViewer: cacheService.readLastViewer(),
		readCached: (viewer, queueView) => cacheService.readQueue(viewer, queueView),
		writeCached: (viewer, queueLoad) => cacheService.writeQueue(viewer, queueLoad),
		fetchFirstPage: (queueView) =>
			Effect.gen(function* () {
				if (queueView.mode === "mergeQueue") {
					const [configured, authoredLoad, assignedLoad] = yield* Effect.all(
						[
							loadStoredMergeQueueRepos,
							get.resultOnce(pullRequestQueueFor(AUTHORED_VIEW), { suspendOnWaiting: true }).pipe(Effect.catch(() => Effect.succeed(null))),
							get.resultOnce(pullRequestQueueFor(ASSIGNED_VIEW), { suspendOnWaiting: true }).pipe(Effect.catch(() => Effect.succeed(null))),
						],
						{ concurrency: "unbounded" },
					)
					const activePullRequests = [...(authoredLoad?.data ?? []), ...(assignedLoad?.data ?? [])]
					const targets = extractMergeQueueTargets(configured, activePullRequests)
					devLog("pullRequestsAtom:fetchMergeQueue", { cacheKey, targets })
					if (targets.length === 0) return { items: [], endCursor: null, hasNextPage: false }
					const fetch = github.listMergeQueueEntries(targets).pipe(Effect.map((items) => ({ items, endCursor: null, hasNextPage: false })))
					return yield* retryItemQueueFirstPage(fetch, retryProgressFor(view), (error) => isForeground() && shouldRetryPullRequestQueueFetch(error))
				}
				const listInput = viewToListInput(queueView, null, Math.min(pullRequestPageSize, config.prFetchLimit))
				devLog("pullRequestsAtom:fetch", { cacheKey, listInput, query: searchQualifier(listInput) })
				const fetch = github.listPullRequestPage(listInput)
				return yield* retryItemQueueFirstPage(fetch, retryProgressFor(view), (error) => isForeground() && shouldRetryPullRequestQueueFetch(error))
			}),
		freshLoad: (queueView, page, existing) => freshPullRequestLoad(queueView, page, existing, config.prFetchLimit),
		trimCache: (cache) => cache,
	})
	devLog("pullRequestsAtom:done", {
		cacheKey,
		loadView: load.view,
		dataLen: load.data.length,
		sampleAuthors: load.data.slice(0, 8).map((pr) => pr.author),
	})
	return load
})

// A count and an open tab share one request for the same view. The family
// keys include repository scope, so a response cannot land in another queue.
export const pullRequestQueueFor: (view: PullRequestView) => Atom.Atom<AsyncResult.AsyncResult<PullRequestLoad, unknown>> = Atom.family((view: PullRequestView) =>
	githubRuntime.atom(
		Effect.fnUntraced(function* (get) {
			return yield* loadPullRequestQueue(view, () => viewCacheKey(get.once(activeViewAtom)) === viewCacheKey(view), get)
		}),
	),
)
export const pullRequestsAtom = Atom.make((get) => get(pullRequestQueueFor(get(activeViewAtom))))

// Keep both inbox queues mounted while changing tabs.
export const prefetchPullRequestTabsAtom = Atom.make((get) => {
	for (const view of activePullRequestViews()) get.mount(pullRequestQueueFor(view))
})

export const usernameAtom = githubRuntime.atom(GitHubService.use((github) => github.getAuthenticatedUser())).pipe(Atom.keepAlive)

export const listOpenPullRequestPageAtom = githubRuntime.fn<ItemListInput<"pullRequest">>()((input) => GitHubService.use((github) => github.listPullRequestPage(input)))

const applyPullRequestDetail = (loads: Partial<Record<string, PullRequestLoad>>, detail: PullRequestItem) => {
	let changed = false
	const next = { ...loads }
	for (const [cacheKey, load] of Object.entries(loads)) {
		if (!load) continue
		const index = load.data.findIndex((pullRequest) => pullRequest.url === detail.url)
		if (index < 0) continue
		const data = [...load.data]
		data[index] = mergePullRequestDetail(load.data[index]!, detail)
		next[cacheKey] = { ...load, data }
		changed = true
	}
	return changed ? next : loads
}

const applyCompletedPullRequestDetail = (completed: Readonly<Record<string, PullRequestItem>>, detail: PullRequestItem) => {
	const current = completed[detail.url]
	if (!current) return completed
	return {
		...completed,
		[detail.url]: mergePullRequestDetail(current, detail),
	}
}

// Each PR revision gets its own async atom and Effect lifetime. `Atom.family`
// weakly memoizes members, while `AtomRegistry.getResult` temporarily mounts a
// requested member until it settles. This keeps concurrent detail requests
// isolated by key; a singleton `runtime.fn` would be latest-wins and let one PR
// invocation interrupt another.
export const pullRequestDetailsForRevision = Atom.family((revisionKey: string) =>
	githubRuntime
		.atom(
			Effect.gen(function* () {
				const { repository, number } = parsePullRequestRevisionAtomKey(revisionKey, "detail")
				const cache = yield* CacheService
				const github = yield* GitHubService
				const cached = yield* cache.readPullRequest({ repository, number }).pipe(Effect.catch(() => Effect.succeed(null)))
				if (cached?.detailLoaded && pullRequestRevisionAtomKey(cached) === revisionKey) {
					yield* Atom.update(queueLoadCacheAtom, (loads) => applyPullRequestDetail(loads, cached))
					yield* Atom.update(recentlyCompletedPullRequestsAtom, (completed) => applyCompletedPullRequestDetail(completed, cached))
				}
				const detail = yield* github.getPullRequestDetails(repository, number)
				if (pullRequestRevisionAtomKey(detail) !== revisionKey) return detail
				const loads = yield* Atom.get(queueLoadCacheAtom)
				const completed = yield* Atom.get(recentlyCompletedPullRequestsAtom)
				const summary =
					Object.values(loads)
						.flatMap((load) => load?.data ?? [])
						.find((pullRequest) => pullRequest.url === detail.url) ?? completed[detail.url]
				const mergedDetail = summary ? mergePullRequestDetail(summary, detail) : detail
				yield* Atom.update(queueLoadCacheAtom, (current) => applyPullRequestDetail(current, mergedDetail))
				yield* Atom.update(recentlyCompletedPullRequestsAtom, (current) => applyCompletedPullRequestDetail(current, mergedDetail))
				yield* cache.upsertPullRequest(mergedDetail).pipe(Effect.catch(() => Effect.void))
				return mergedDetail
			}),
		)
		.pipe(Atom.setIdleTTL(0)),
)

export const writeQueueCacheAtom = githubRuntime.fn<{ readonly viewer: string; readonly load: PullRequestLoad }>()(({ viewer, load }) =>
	CacheService.use((cache) => cache.writeQueue(viewer, load)),
)
export const pruneCacheAtom = githubRuntime.fn<void>()(() => CacheService.use((cache) => cache.prune()))

export const addPullRequestLabelAtom = githubRuntime.fn<{ readonly repository: string; readonly number: number; readonly label: string }>()((input) =>
	GitHubService.use((github) => github.addPullRequestLabel(input.repository, input.number, input.label)),
)
export const removePullRequestLabelAtom = githubRuntime.fn<{ readonly repository: string; readonly number: number; readonly label: string }>()((input) =>
	GitHubService.use((github) => github.removePullRequestLabel(input.repository, input.number, input.label)),
)
export const toggleDraftAtom = githubRuntime.fn<{ readonly repository: string; readonly number: number; readonly isDraft: boolean }>()((input) =>
	GitHubService.use((github) => github.toggleDraftStatus(input.repository, input.number, input.isDraft)),
)

export const getPullRequestMergeInfoAtom = githubRuntime.fn<{ readonly repository: string; readonly number: number }>()((input) =>
	GitHubService.use((github) => github.getPullRequestMergeInfo(input.repository, input.number)),
)
export const getRepositoryMergeMethodsAtom = githubRuntime.fn<string>()((repository) => GitHubService.use((github) => github.getRepositoryMergeMethods(repository)))
export const mergePullRequestAtom = githubRuntime.fn<{ readonly repository: string; readonly number: number; readonly action: PullRequestMergeAction }>()((input) =>
	GitHubService.use((github) => github.mergePullRequest(input.repository, input.number, input.action)),
)
export const dequeuePullRequestAtom = githubRuntime.fn<{ readonly repository: string; readonly number: number; readonly pullRequestId?: string | null }>()((input) =>
	GitHubService.use((github) => github.dequeuePullRequest(input.repository, input.number, input.pullRequestId)),
)
export const closePullRequestAtom = githubRuntime.fn<{ readonly repository: string; readonly number: number }>()((input) =>
	GitHubService.use((github) => github.closePullRequest(input.repository, input.number)),
)

// === Derived atoms (PR list pipeline) ===
// Pure resolver for the current view's load: prefer the in-memory cache for
// the active view; fall back to the latest resolved fetch only if its view
// matches. Inlined into every consumer instead of going through a
// an intermediate load atom — derived atoms that read multiple
// upstream atoms can fail to re-evaluate cleanly under effect-atom's dep
// propagation for certain transitions (reproduced by switching
// Repository(X) -> Queue(authored, X)), leaving stale `view`/`data` for
// the new active view. Reading the underlying atoms in each consumer puts
// that consumer on the underlying atoms' dep graph directly, which DOES
// re-evaluate, so the fix is uniform.
export const resolveLoad = (
	view: PullRequestView,
	cache: Partial<Record<string, PullRequestLoad>>,
	result: AsyncResult.AsyncResult<PullRequestLoad, unknown>,
): PullRequestLoad | null => resolveItemLoad(view, cache, result, viewCacheKey)

const getCurrentPullRequestsResult = (get: Atom.AtomContext) => get(pullRequestsAtom)

const cachedPullRequestLoad = (get: Atom.AtomContext): PullRequestLoad | null => get(queueLoadCacheAtom)[viewCacheKey(get(activeViewAtom))] ?? null

export const pullRequestStatusAtom = Atom.make((get): LoadStatus => {
	const result = getCurrentPullRequestsResult(get)
	const load = resolveLoad(get(activeViewAtom), get(queueLoadCacheAtom), result)
	if (result.waiting && load === null) return "loading"
	if (AsyncResult.isFailure(result) && load === null) return "error"
	return "ready"
})

export const activeViewsAtom = Atom.make(() => activePullRequestViews())
export const loadedPullRequestCountAtom = Atom.make((get) => cachedPullRequestLoad(get)?.data.length ?? 0)
export const hasMorePullRequestsAtom = Atom.make((get) => {
	const load = cachedPullRequestLoad(get)
	return Boolean(load?.hasNextPage && load.data.length < config.prFetchLimit)
})

// Queue cache key currently being load-more'd, or null if no fetch is in
// flight. Lives in atom-land so command bodies + commands.disabledReason can
// read the loading state without going through the useLoadMore hook return.
export const loadingMoreKeyAtom = Atom.make<string | null>(null).pipe(Atom.keepAlive)

export const isLoadingMorePullRequestsAtom = Atom.make((get) => {
	const key = get(loadingMoreKeyAtom)
	return key !== null && key === viewCacheKey(get(activeViewAtom))
})

export const pullRequestFetchInFlightAtom = Atom.make((get) => getCurrentPullRequestsResult(get).waiting)

export const pullRequestLoadMoreSlotAvailableAtom = Atom.make((get) => {
	return !get(pullRequestFetchInFlightAtom) && get(effectiveFilterQueryAtom).length === 0 && get(hasMorePullRequestsAtom) && get(visiblePullRequestsAtom).length > 0
})

// Selection rests on the load-more pseudo-row when the index is one past the
// last visible PR. Surfaces an explicit boolean so the keymap layer can branch
// Enter onto `loadMorePullRequests` instead of `detail.open`, and the renderer
// can highlight the row.
export const loadMoreRowSelectedAtom = Atom.make((get) => {
	const visible = get(visiblePullRequestsAtom)
	return get(pullRequestLoadMoreSlotAvailableAtom) && get(selectedIndexAtom) === visible.length
})

export const displayedPullRequestsAtom = Atom.make((get) => {
	const view = get(activeViewAtom)
	// Fetches publish successful/cached loads into this keyed display cache.
	const load = get(queueLoadCacheAtom)[viewCacheKey(view)] ?? null
	const overrides = get(pullRequestOverridesAtom)
	const recentlyCompleted = get(recentlyCompletedPullRequestsAtom)
	devLog("displayedPullRequestsAtom", {
		view,
		loadView: load?.view,
		loadDataLen: load?.data.length ?? 0,
		overridesCount: Object.keys(overrides).length,
		recentlyCompletedCount: Object.keys(recentlyCompleted).length,
	})
	const source = load?.data ?? []
	const seenUrls = new Set<string>()
	const open = source.map((pullRequest) => {
		seenUrls.add(pullRequest.url)
		return recentlyCompleted[pullRequest.url] ?? overrides[pullRequest.url] ?? pullRequest
	})
	const orphans = Object.values(recentlyCompleted).filter((pullRequest) => !seenUrls.has(pullRequest.url))
	if (view.mode === "mergeQueue") {
		return [...open, ...orphans].sort((left, right) => {
			const repoCmp = left.repository.localeCompare(right.repository)
			if (repoCmp !== 0) return repoCmp
			const branchCmp = (left.mergeQueue?.branch ?? left.baseRefName).localeCompare(right.mergeQueue?.branch ?? right.baseRefName)
			if (branchCmp !== 0) return branchCmp
			return (left.mergeQueue?.position ?? Number.MAX_SAFE_INTEGER) - (right.mergeQueue?.position ?? Number.MAX_SAFE_INTEGER)
		})
	}
	// Sort by updatedAt DESC. Server already sorts this way, but pagination
	// drift and merged orphans can scramble the order — guarantee it here.
	return [...open, ...orphans].sort((left, right) => right.updatedAt.getTime() - left.updatedAt.getTime())
})

export const filteredPullRequestsAtom = Atom.make((get) => {
	// Scope filtering ("only mine") is enforced server-side via the view's
	// search qualifier; no client-side author filter is needed here.
	const view = get(activeViewAtom)
	const pullRequests = get(displayedPullRequestsAtom)
	const query = get(effectiveFilterQueryAtom)
	return filterByScore(pullRequests, query, pullRequestFilterScore, (pullRequest) =>
		view.mode === "mergeQueue" ? -(pullRequest.mergeQueue?.position ?? Number.MAX_SAFE_INTEGER) : pullRequest.updatedAt.getTime(),
	)
})

export const visibleGroupsAtom = Atom.make((get) => {
	const view = get(activeViewAtom)
	const items = get(filteredPullRequestsAtom)
	if (view.mode === "authored") return groupAuthored(items)
	if (view.mode === "mergeQueue") return groupMergeQueue(items)
	return groupAssignments(items)
})

export const visiblePullRequestsAtom = Atom.make((get) => get(visibleGroupsAtom).flatMap(([, pullRequests]) => pullRequests))

export const groupStartsAtom = Atom.make((get) => {
	const groups = get(visibleGroupsAtom)
	const starts: number[] = []
	for (let index = 0; index < groups.length; index++) {
		if (index === 0) starts.push(0)
		else starts.push(starts[index - 1]! + groups[index - 1]![1].length)
	}
	return starts
})

export const selectedPullRequestAtom = Atom.make((get) => {
	const pullRequests = get(visiblePullRequestsAtom)
	const index = get(selectedIndexAtom)
	return pullRequests[index] ?? null
})
