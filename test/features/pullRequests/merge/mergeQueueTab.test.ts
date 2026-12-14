import { describe, expect, test } from "bun:test"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect, Layer, Schema } from "effect"
import type { PullRequestItem } from "../../../../src/features/pullRequests/model/domain.ts"
import { buildPullRequestListRows } from "../../../../src/features/pullRequests/PullRequestList.tsx"
import { groupMergeQueue, pullRequestRowDisplay, pullRequestStatusTokens } from "../../../../src/features/pullRequests/presentation.ts"
import { CacheService } from "../../../../src/services/CacheService.ts"
import { CommandError, CommandRunner } from "../../../../src/services/CommandRunner.ts"
import { GitHubService } from "../../../../src/services/github/GitHubService.ts"

const rawSummaryNode = (repository: string, number: number, title: string, baseRefName = "main", id = `PR_${number}`) => ({
	id,
	number,
	title,
	isDraft: false,
	reviewDecision: "APPROVED",
	autoMergeRequest: null,
	mergeQueueEntry: null,
	state: "OPEN",
	merged: false,
	createdAt: "2026-08-20T10:00:00Z",
	updatedAt: "2026-08-21T10:00:00Z",
	closedAt: null,
	url: `https://github.com/${repository}/pull/${number}`,
	author: { login: "alice", avatarUrl: null },
	headRefOid: `sha-${number}`,
	headRefName: `feat/${number}`,
	baseRefName,
	repository: { nameWithOwner: repository, defaultBranchRef: { name: "main" } },
})

describe("GitHubService merge queue queries & dequeue", () => {
	test("listMergeQueueEntries fetches targets, skips null queues, sorts by position, and isolates per-repo errors", async () => {
		const calls: string[][] = []
		const commandLayer = Layer.succeed(
			CommandRunner,
			CommandRunner.of({
				run: () => Effect.die("unexpected run"),
				runSchema: (schema, command, args) =>
					Effect.gen(function* () {
						calls.push([command, ...args])
						const owner = args.find((a) => a.startsWith("owner="))?.slice("owner=".length)
						const name = args.find((a) => a.startsWith("name="))?.slice("name=".length)
						const branch = args.find((a) => a.startsWith("branch="))?.slice("branch=".length) ?? null
						const repo = `${owner}/${name}`
						if (repo === "org/denied") {
							return yield* new CommandError({ command, args: [...args], detail: "Resource not accessible", cause: "denied" })
						}
						if (repo === "org/no-queue") {
							return yield* Schema.decodeUnknownEffect(schema)({
								data: { repository: { defaultBranchRef: { name: "main" }, mergeQueue: null } },
							})
						}
						return yield* Schema.decodeUnknownEffect(schema)({
							data: {
								repository: {
									defaultBranchRef: { name: "main" },
									mergeQueue: {
										entries: {
											nodes: [
												{
													id: "mqe-2",
													position: 2,
													state: "AWAITING_CHECKS",
													enqueuedAt: "2026-08-21T11:50:00Z",
													estimatedTimeToMerge: 420,
													enqueuer: { login: "bob" },
													pullRequest: rawSummaryNode(repo, 202, "Second in queue", branch ?? "main", "PR_202"),
												},
												null,
												{
													id: "mqe-1",
													position: 1,
													state: "MERGEABLE",
													enqueuedAt: "2026-08-21T11:45:00Z",
													estimatedTimeToMerge: 120,
													enqueuer: { login: "alice" },
													pullRequest: rawSummaryNode(repo, 201, "First in queue", branch ?? "main", "PR_201"),
												},
											],
										},
									},
								},
							},
						})
					}),
			}),
		)

		const layer = GitHubService.layerNoDeps.pipe(Layer.provide(commandLayer))
		const entries = await Effect.runPromise(
			GitHubService.use((github) =>
				github.listMergeQueueEntries([
					{ repository: "org/queued", branch: null },
					{ repository: "org/no-queue", branch: null },
					{ repository: "org/denied", branch: "release" },
				]),
			).pipe(Effect.provide(layer)),
		)

		expect(entries.map((e) => [e.number, e.mergeQueue?.position, e.mergeQueue?.state, e.mergeQueue?.pullRequestId])).toEqual([
			[201, 1, "mergeable", "PR_201"],
			[202, 2, "awaiting_checks", "PR_202"],
		])
		const queuedCall = calls.find((call) => call.includes("name=queued"))
		const deniedCall = calls.find((call) => call.includes("name=denied"))
		expect(queuedCall).toBeDefined()
		expect(queuedCall).not.toContain("branch=null")
		expect(deniedCall).toContain("branch=release")
	})

	test("listMergeQueueEntries returns empty immediately when given no targets", async () => {
		let called = false
		const commandLayer = Layer.succeed(
			CommandRunner,
			CommandRunner.of({
				run: () =>
					Effect.suspend(() => {
						called = true
						return Effect.die("unexpected")
					}),
				runSchema: () =>
					Effect.suspend(() => {
						called = true
						return Effect.die("unexpected")
					}),
			}),
		)
		const layer = GitHubService.layerNoDeps.pipe(Layer.provide(commandLayer))
		const entries = await Effect.runPromise(GitHubService.use((github) => github.listMergeQueueEntries([])).pipe(Effect.provide(layer)))
		expect(entries).toEqual([])
		expect(called).toBe(false)
	})

	test("dequeuePullRequest uses supplied node id directly and looks up id when omitted", async () => {
		const calls: string[][] = []
		const commandLayer = Layer.succeed(
			CommandRunner,
			CommandRunner.of({
				run: (command, args) =>
					Effect.suspend(() => {
						calls.push([command, ...args])
						return Effect.succeed({ stdout: "", stderr: "", exitCode: 0 })
					}),
				runSchema: (schema, command, args) =>
					Effect.suspend(() => {
						calls.push([command, ...args])
						return Schema.decodeUnknownEffect(schema)({
							data: { repository: { pullRequest: { id: "PR_LOOKUP_99" } } },
						})
					}),
			}),
		)
		const layer = GitHubService.layerNoDeps.pipe(Layer.provide(commandLayer))

		await Effect.runPromise(GitHubService.use((github) => github.dequeuePullRequest("org/repo", 42, "PR_KNOWN_42")).pipe(Effect.provide(layer)))
		expect(calls).toHaveLength(1)
		expect(calls[0]).toContain("id=PR_KNOWN_42")
		expect(calls[0]?.find((arg) => arg.startsWith("query="))).toContain("dequeuePullRequest")

		await Effect.runPromise(GitHubService.use((github) => github.dequeuePullRequest("org/repo", 99)).pipe(Effect.provide(layer)))
		expect(calls).toHaveLength(3)
		expect(calls[1]?.find((arg) => arg.startsWith("query="))).toContain("PullRequestNodeId")
		expect(calls[2]).toContain("id=PR_LOOKUP_99")
	})
})

describe("merge queue grouping, display, and SQLite cache", () => {
	const queuedPr = (
		overrides: Partial<PullRequestItem> & { position: number; queueState: NonNullable<PullRequestItem["mergeQueue"]>["state"]; branch?: string },
	): PullRequestItem => {
		const repository = overrides.repository ?? "org/repo-a"
		const number = overrides.number ?? 100 + overrides.position
		const branch = overrides.branch ?? "main"
		return {
			repository,
			author: "alice",
			headRefOid: `sha-${number}`,
			headRefName: `feat/${number}`,
			baseRefName: branch,
			defaultBranchName: "main",
			number,
			title: `Queued PR #${number}`,
			body: "",
			labels: [],
			additions: 10,
			deletions: 2,
			changedFiles: 1,
			state: "open",
			reviewStatus: "approved",
			checkStatus: "pending",
			checkSummary: "checks 1/2",
			checks: [],
			autoMergeEnabled: false,
			mergeQueue: {
				id: `mqe-${number}`,
				pullRequestId: `PR_${number}`,
				branch,
				position: overrides.position,
				state: overrides.queueState,
				enqueuedAt: new Date("2026-08-21T11:55:00Z"),
				estimatedTimeToMergeSeconds: 300,
				enqueuer: "alice",
			},
			detailLoaded: true,
			createdAt: new Date("2026-08-20T10:00:00Z"),
			updatedAt: new Date("2026-08-21T11:55:00Z"),
			closedAt: null,
			url: `https://github.com/${repository}/pull/${number}`,
			...overrides,
		}
	}

	test("groupMergeQueue orders positions ascending and labels non-default branches", () => {
		const items = [
			queuedPr({ repository: "org/repo-a", position: 2, queueState: "awaiting_checks" }),
			queuedPr({ repository: "org/repo-a", position: 1, queueState: "mergeable" }),
			queuedPr({ repository: "org/repo-a", number: 500, position: 1, queueState: "queued", branch: "release" }),
		]
		const groups = groupMergeQueue(items)
		expect(groups.map(([label, prs]) => [label, prs.map((p) => p.mergeQueue?.position)])).toEqual([
			["org/repo-a", [1, 2]],
			["org/repo-a → release", [1]],
		])
	})

	test("row display and status tokens reflect merge queue state", () => {
		const item = queuedPr({ position: 2, queueState: "awaiting_checks" })
		expect(pullRequestRowDisplay(item, false, true).badge?.text).toBe("checking")
		expect(pullRequestRowDisplay(item, false, false).badge?.text).toBe("q#2")
		expect(pullRequestStatusTokens(item).some((t) => t.text === "queue #2")).toBe(true)

		const emptyRows = buildPullRequestListRows({
			groups: [],
			status: "ready",
			error: null,
			filterText: "",
			loadedCount: 0,
			hasMore: false,
			isLoadingMore: false,
			showTitle: false,
			mergeQueueMode: true,
		})
		expect(emptyRows).toEqual([{ _tag: "message", text: "- No pull requests in merge queue.", color: expect.any(String) }])
	})

	test("CacheService round-trips mergeQueue view and PullRequestMergeQueueEntry metadata", async () => {
		const dir = mkdtempSync(join(tmpdir(), "ghui-mq-cache-"))
		try {
			const dbPath = join(dir, "cache.sqlite")
			const layer = CacheService.layerSqliteFile(dbPath)
			const view = { _tag: "Queue" as const, mode: "mergeQueue" as const, repository: null }
			const item = queuedPr({ position: 1, queueState: "locked" })
			const loaded = await Effect.runPromise(
				CacheService.use((cache) =>
					Effect.gen(function* () {
						yield* cache.writeQueue("alice", {
							view,
							data: [item],
							fetchedAt: new Date(),
							endCursor: null,
							hasNextPage: false,
						})
						return yield* cache.readQueue("alice", view)
					}),
				).pipe(Effect.provide(layer)),
			)
			expect(loaded?.view).toEqual(view)
			expect(loaded?.data[0]?.mergeQueue).toEqual(item.mergeQueue)
		} finally {
			rmSync(dir, { recursive: true, force: true })
		}
	})
})
