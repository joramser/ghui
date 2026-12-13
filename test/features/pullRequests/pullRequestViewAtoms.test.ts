import { describe, expect, test } from "bun:test"
import { runIsolatedProbe } from "../../isolatedProbe.ts"

describe("item view atoms", () => {
	test("switching tabs during a pending count fetch shares the same first page", async () => {
		const probe = `
   import { Effect, Layer } from "effect"
   import * as AtomRegistry from "effect/reactivity/AtomRegistry"
   import { GitHubService } from "./src/services/github/GitHubService.ts"
   import { CacheService } from "./src/services/CacheService.ts"
   import { githubRuntime } from "./src/services/runtime.ts"
   import { activeViewAtom, pullRequestsAtom, prefetchPullRequestTabsAtom, pullRequestQueueFor } from "./src/features/pullRequests/atoms.ts"
   const calls = []
   let release
   const pending = new Promise(resolve => { release = resolve })
   const layer = Layer.merge(CacheService.disabledLayer, Layer.succeed(GitHubService, {
     getAuthenticatedUser: () => Effect.succeed("me"),
     listPullRequestPage: ({mode}) => Effect.promise(async () => {
       calls.push(mode)
       await pending
       return {items:[],endCursor:null,hasNextPage:false}
     })
   }))
   const registry = AtomRegistry.make({initialValues:[[githubRuntime.layer, layer]]})
   registry.mount(pullRequestsAtom)
   registry.mount(prefetchPullRequestTabsAtom)
   const queue = mode => ({_tag:"Queue",mode,repository:null})
   for (const mode of ["assigned","authored","assigned","authored"]) {
     registry.set(activeViewAtom, queue(mode))
     registry.get(pullRequestsAtom)
     await Bun.sleep(1)
   }
   release()
   await Promise.all(["assigned","authored"].map(mode => Effect.runPromise(AtomRegistry.getResult(registry, pullRequestQueueFor(queue(mode)), {suspendOnWaiting:true}))))
   console.log(calls.sort().join(","))
   registry.dispose()
 `
		expect(await runIsolatedProbe(probe, { GHUI_MOCK_PR_COUNT: "2" })).toBe("assigned,authored")
	})

	test("reactive queue atoms publish each settled mock View under its own cache key", async () => {
		const probe = `
			import * as AsyncResult from "effect/reactivity/AsyncResult"
			import * as AtomRegistry from "effect/reactivity/AtomRegistry"
			import { activeViewAtom, pullRequestsAtom, queueLoadCacheAtom } from "./src/features/pullRequests/atoms.ts"
			import { viewCacheKey } from "./src/features/pullRequests/model/pullRequestViews.ts"
			const registry = AtomRegistry.make()
			const waitFor = (atom) => new Promise((resolve, reject) => {
				const settle = (result) => {
					if (result.waiting) return false
					if (AsyncResult.isFailure(result)) reject(result.cause)
					else if (AsyncResult.isSuccess(result)) resolve(result.value)
					else return false
					return true
				}
				if (settle(registry.get(atom))) return
				let unsubscribe = () => {}
				unsubscribe = registry.subscribe(atom, (result) => {
					if (settle(result)) unsubscribe()
				})
			})
			const prViews = [
				{ _tag: "Queue", mode: "authored", repository: null },
				{ _tag: "Queue", mode: "assigned", repository: null },
			]
			for (const view of prViews) {
				registry.set(activeViewAtom, view)
				await waitFor(pullRequestsAtom)
			}
			const prCache = registry.get(queueLoadCacheAtom)
			console.log(prViews.every((view) => prCache[viewCacheKey(view)]?.view === view))
		`
		const stdout = await runIsolatedProbe(probe, {
			GHUI_MOCK_PR_COUNT: "20",
			GHUI_MOCK_REPOSITORY: "owner/repo",
			GHUI_PR_FETCH_LIMIT: "2",
		})
		expect(stdout).toBe("true")
	})

	test("keyed detail atoms isolate concurrent pull request requests", async () => {
		const probe = `
			import { Effect } from "effect"
			import * as AtomRegistry from "effect/reactivity/AtomRegistry"
			import { pullRequestDetailsForRevision, recentlyCompletedPullRequestsAtom } from "./src/features/pullRequests/atoms.ts"
			const registry = AtomRegistry.make()
			const completedUrl = "https://github.com/owner/repo/pull/1000"
			const first = pullRequestDetailsForRevision("owner/repo\\u00001000\\u0000deadbeef00000000")
			const second = pullRequestDetailsForRevision("owner/repo\\u00001001\\u0000deadbeef00000001")
			const [firstDetail, secondDetail] = await Promise.all([
				Effect.runPromise(AtomRegistry.getResult(registry, first, { suspendOnWaiting: true })),
				Effect.runPromise(AtomRegistry.getResult(registry, second, { suspendOnWaiting: true })),
			])
			registry.set(recentlyCompletedPullRequestsAtom, { [completedUrl]: { ...firstDetail, state: "closed", closedAt: new Date(), detailLoaded: false } })
			registry.refresh(first)
			await Effect.runPromise(AtomRegistry.getResult(registry, first, { suspendOnWaiting: true }))
			const completed = registry.get(recentlyCompletedPullRequestsAtom)[completedUrl]
			console.log([first !== second, firstDetail.number, secondDetail.number, completed.detailLoaded, completed.state].join(","))
		`
		const stdout = await runIsolatedProbe(probe, {
			GHUI_MOCK_PR_COUNT: "2",
			GHUI_MOCK_REPO_COUNT: "1",
			GHUI_MOCK_REPOSITORY: "owner/repo",
			GHUI_MOCK_FIXTURE_PATH: "off",
		})
		expect(stdout).toBe("true,1000,1001,true,closed")
	})

	test("HOME exposes one canonical load-more slot and hides it while filtering", async () => {
		const probe = `
			import { Effect } from "effect"
			import * as AtomRegistry from "effect/reactivity/AtomRegistry"
			import { filterQueryAtom } from "./src/features/pullRequests/filter/atoms.ts"
			import { activeViewAtom, pullRequestLoadMoreSlotAvailableAtom, pullRequestsAtom } from "./src/features/pullRequests/atoms.ts"
			const registry = AtomRegistry.make()
			const view = { _tag: "Queue", mode: "authored", repository: null }
			registry.set(activeViewAtom, view)
			await Effect.runPromise(AtomRegistry.getResult(registry, pullRequestsAtom, { suspendOnWaiting: true }))
			const before = registry.get(pullRequestLoadMoreSlotAvailableAtom)
			registry.set(filterQueryAtom, "anything")
			const filtered = registry.get(pullRequestLoadMoreSlotAvailableAtom)
			console.log([before, filtered].join(","))
		`
		const stdout = await runIsolatedProbe(probe, {
			GHUI_MOCK_PR_COUNT: "20",
			GHUI_MOCK_FIXTURE_PATH: "off",
			GHUI_PR_PAGE_SIZE: "2",
			GHUI_PR_FETCH_LIMIT: "20",
		})
		expect(stdout).toBe("true,false")
	})

	test("switching between subscribed inbox views reads each view's cached rows", async () => {
		const probe = `
			import * as AtomRegistry from "effect/reactivity/AtomRegistry"
			import { activeViewAtom, loadedPullRequestCountAtom, queueLoadCacheAtom, visiblePullRequestsAtom } from "./src/features/pullRequests/atoms.ts"
			import { viewCacheKey } from "./src/features/pullRequests/model/pullRequestViews.ts"
			const registry = AtomRegistry.make()
			const assignedView = { _tag: "Queue", mode: "assigned", repository: null }
			const authoredView = { _tag: "Queue", mode: "authored", repository: null }
			const item = (number, author) => ({ repository: "anomalyco/opencode", author, number, url: String(number), createdAt: new Date(2026, 0, number), updatedAt: new Date(2026, 0, number) })
			const load = (view, data) => ({ view, data, fetchedAt: new Date(), endCursor: null, hasNextPage: false })
			registry.set(queueLoadCacheAtom, {
				[viewCacheKey(assignedView)]: load(assignedView, [item(1, "kitlangton"), item(2, "another-author")]),
				[viewCacheKey(authoredView)]: load(authoredView, [item(1, "kitlangton")]),
			})
			registry.set(activeViewAtom, assignedView)
			const unsubscribe = registry.subscribe(visiblePullRequestsAtom, () => {})
			registry.get(visiblePullRequestsAtom)
			registry.set(activeViewAtom, authoredView)
			const visible = registry.get(visiblePullRequestsAtom)
			console.log(visible.map((pullRequest) => pullRequest.author).join(",") + "|" + registry.get(loadedPullRequestCountAtom))
			unsubscribe()
		`
		const stdout = await runIsolatedProbe(probe)
		expect(stdout).toBe("kitlangton|1")
	})

	test("concurrent comment fetches stay isolated across pull requests", async () => {
		const probe = `
			import { Effect, Layer } from "effect"
			import * as AtomRegistry from "effect/reactivity/AtomRegistry"
			import { GitHubService } from "./src/services/github/GitHubService.ts"
			import { CacheService } from "./src/services/CacheService.ts"
			import { githubRuntime } from "./src/services/runtime.ts"
			import { pullRequestCommentsFor } from "./src/features/pullRequests/comments/atoms.ts"
			const layer = Layer.merge(CacheService.disabledLayer, Layer.succeed(GitHubService, {
				listPullRequestComments: (repository, number) =>
					Effect.sleep(number === 1 ? "60 millis" : "10 millis").pipe(
						Effect.as([{ _tag: "comment", id: repository + "#" + number, author: "a", body: "b", createdAt: null, url: null }]),
					),
			}))
			const registry = AtomRegistry.make({ initialValues: [[githubRuntime.layer, layer]] })
			const fetchComments = (repository, number) => {
				const atom = pullRequestCommentsFor(repository + "\\u0000" + number)
				registry.refresh(atom)
				return Effect.runPromise(AtomRegistry.getResult(registry, atom, { suspendOnWaiting: true }))
			}
			const [first, second] = await Promise.all([fetchComments("owner/repo", 1), fetchComments("owner/repo", 2)])
			console.log([first[0]?.id, second[0]?.id].join(","))
			registry.dispose()
		`
		expect(await runIsolatedProbe(probe, { GHUI_MOCK_PR_COUNT: "1" })).toBe("owner/repo#1,owner/repo#2")
	})
})
