import { describe, expect, test } from "bun:test"
import { runIsolatedProbe } from "../../isolatedProbe.ts"

describe("PR command derivations", () => {
	test("disables PR mutations for closed pull requests", async () => {
		const probe = `
			import * as AtomRegistry from "effect/reactivity/AtomRegistry"
			import { noOpenPullRequestReasonAtom } from "./src/app/commands/derivations.ts"
			import { activeViewAtom, queueLoadCacheAtom } from "./src/features/pullRequests/atoms.ts"
			const registry = AtomRegistry.make()
			const view = { _tag: "Queue", mode: "authored", repository: null }
			const pr = { repository: "owner/repo", author: "kit", headRefOid: "abc", headRefName: "feature", baseRefName: "main", defaultBranchName: "main", number: 1, title: "Closed PR", body: "", labels: [], additions: 0, deletions: 0, changedFiles: 0, state: "closed", reviewStatus: "none", checkStatus: "none", checkSummary: null, checks: [], autoMergeEnabled: false, detailLoaded: false, createdAt: new Date(), updatedAt: new Date(), closedAt: null, url: "https://github.com/owner/repo/pull/1" }
			registry.set(activeViewAtom, view)
			registry.set(queueLoadCacheAtom, { "pullRequest:authored:_": { view, data: [pr], fetchedAt: new Date(), endCursor: null, hasNextPage: false } })
			console.log(registry.get(noOpenPullRequestReasonAtom))
		`
		const stdout = await runIsolatedProbe(probe)
		expect(stdout).toBe("Pull request is not open.")
	})
})
