import { describe, expect, test } from "bun:test"
import { Effect, Layer, Schema } from "effect"
import { CommandRunner, type CommandResult } from "../../../src/services/CommandRunner.ts"
import { GitHubService } from "../../../src/services/github/GitHubService.ts"
import { classifyGitHubRateLimit, isGitHubRateLimitError } from "../../../src/services/githubRateLimit.ts"

interface RecordedCall {
	readonly command: string
	readonly args: readonly string[]
}

const fakeCommandRunner = (response: string | ((args: readonly string[]) => string), recorder: RecordedCall[]) =>
	Layer.succeed(
		CommandRunner,
		CommandRunner.of({
			run: (command, args) => {
				recorder.push({ command, args: [...args] })
				const result: CommandResult = { stdout: typeof response === "string" ? response : response(args), stderr: "", exitCode: 0 }
				return Effect.succeed(result)
			},
			runSchema: <S extends Schema.Top>(schema: S, command: string, args: readonly string[]) => {
				recorder.push({ command, args: [...args] })
				return Effect.try({
					try: () => JSON.parse(typeof response === "string" ? response : response(args)) as unknown,
					catch: (cause) => cause,
				}).pipe(Effect.flatMap((value) => Schema.decodeUnknownEffect(schema)(value))) as Effect.Effect<S["Type"], never, S["DecodingServices"]>
			},
		}),
	)

const baseIssueResponse = JSON.stringify({
	id: 9001,
	user: { login: "kit" },
	body: "Updated body",
	created_at: "2026-01-01T00:00:00Z",
	updated_at: "2026-01-02T00:00:00Z",
	html_url: "https://github.com/owner/repo/issues/1#issuecomment-9001",
	url: "https://api.github.com/repos/owner/repo/issues/comments/9001",
})

const baseReviewResponse = JSON.stringify({
	id: 7777,
	node_id: "PRRC_abc",
	user: { login: "kit" },
	body: "Updated review body",
	created_at: "2026-01-01T00:00:00Z",
	updated_at: "2026-01-02T00:00:00Z",
	path: "src/foo.ts",
	line: 42,
	original_line: 42,
	side: "RIGHT",
	in_reply_to_id: null,
	html_url: "https://github.com/owner/repo/pull/1#discussion_r7777",
	url: "https://api.github.com/repos/owner/repo/pulls/comments/7777",
})

const runWith = <A>(effect: Effect.Effect<A, unknown, GitHubService>, layer: Layer.Layer<GitHubService>) =>
	Effect.runPromise(effect.pipe(Effect.provide(layer)) as Effect.Effect<A>)

const operationCall = (recorder: readonly RecordedCall[]) => {
	expect(recorder.filter((call) => call.args[0] === "api" && call.args[1] === "user")).toHaveLength(1)
	const call = recorder.find((call) => !(call.args[0] === "api" && call.args[1] === "user"))
	if (!call) throw new Error("Expected a GitHub operation after authentication")
	return call
}

const repositoryPullRequestListResponse = JSON.stringify({
	data: {
		repository: {
			pullRequests: {
				nodes: [
					{
						number: 42,
						title: "Keep startup queries cheap",
						isDraft: false,
						reviewDecision: null,
						autoMergeRequest: null,
						state: "OPEN",
						merged: false,
						createdAt: "2026-01-01T00:00:00Z",
						updatedAt: "2026-01-01T00:00:00Z",
						closedAt: null,
						url: "https://github.com/owner/repo/pull/42",
						author: { login: "kit" },
						headRefOid: "abc123",
						headRefName: "cheap-list-query",
						baseRefName: "main",
						repository: { nameWithOwner: "owner/repo", defaultBranchRef: { name: "main" } },
					},
				],
				pageInfo: { hasNextPage: false, endCursor: null },
			},
		},
	},
})

describe("GitHubService list queries", () => {
	test("shares concurrent authenticated-user lookups", async () => {
		const recorder: RecordedCall[] = []
		const layer = GitHubService.layerNoDeps.pipe(Layer.provide(fakeCommandRunner(JSON.stringify({ login: "kit" }), recorder)))
		const users = await runWith(
			GitHubService.use((github) => Effect.all([github.getAuthenticatedUser(), github.getAuthenticatedUser(), github.getAuthenticatedUser()], { concurrency: "unbounded" })),
			layer,
		)

		expect(users).toEqual(["kit", "kit", "kit"])
		expect(recorder.filter((call) => call.args[0] === "api" && call.args[1] === "user")).toHaveLength(1)
	})

	test("assigned pagination switches from direct requests to team requests", async () => {
		const recorder: RecordedCall[] = []
		const search = JSON.parse(repositoryPullRequestListResponse).data.repository.pullRequests
		const teamEdgesSearch = {
			edges: search.nodes.map((node: unknown, index: number) => ({ cursor: `team-cursor-${index + 1}`, node })),
			pageInfo: search.pageInfo,
		}
		const layer = GitHubService.layerNoDeps.pipe(
			Layer.provide(
				fakeCommandRunner((args) => {
					const query = args.find((arg) => arg.startsWith("query=")) ?? ""
					return JSON.stringify({ data: { search: query.includes("edges {") ? teamEdgesSearch : search } })
				}, recorder),
			),
		)
		const page = (cursor: string | null) =>
			runWith(
				GitHubService.use((github) => github.listPullRequestPage({ kind: "pullRequest", mode: "assigned", repository: null, cursor, pageSize: 1 })),
				layer,
			)
		const first = await page(null)
		expect(first.hasNextPage).toBe(true)
		expect(first.endCursor).toBe("team:")
		const second = await page(first.endCursor)
		expect(second.hasNextPage).toBe(false)
		const calls = recorder.filter((call) => call.args[1] === "graphql")
		expect(calls.map((call) => call.args.find((arg) => arg.startsWith("searchQuery=")))).toEqual([
			"searchQuery=is:pr (assignee:@me OR user-review-requested:@me) is:open archived:false sort:updated-desc",
			"searchQuery=is:pr review-requested:@me -user-review-requested:@me -assignee:@me is:open archived:false sort:updated-desc",
			"searchQuery=is:pr review-requested:@me -user-review-requested:@me -assignee:@me is:open archived:false sort:updated-desc",
		])
		expect(calls[2]?.args.some((arg) => arg.startsWith("after="))).toBe(false)
	})

	test("assigned page 1 merges concurrent direct and team searches with an exact sliced team cursor", async () => {
		const recorder: RecordedCall[] = []
		const baseNode = JSON.parse(repositoryPullRequestListResponse).data.repository.pullRequests.nodes[0]
		const prNode = (number: number) => ({ ...baseNode, number, url: `https://github.com/owner/repo/pull/${number}` })
		const layer = GitHubService.layerNoDeps.pipe(
			Layer.provide(
				fakeCommandRunner((args) => {
					const query = args.find((arg) => arg.startsWith("query=")) ?? ""
					if (query.includes("edges {")) {
						return JSON.stringify({
							data: {
								search: {
									edges: [
										{ cursor: "c1", node: prNode(101) },
										{ cursor: "c2", node: prNode(102) },
										{ cursor: "c3", node: prNode(103) },
									],
									pageInfo: { hasNextPage: false, endCursor: "c3" },
								},
							},
						})
					}
					return JSON.stringify({
						data: {
							search: {
								nodes: [prNode(1)],
								pageInfo: { hasNextPage: false, endCursor: "d1" },
							},
						},
					})
				}, recorder),
			),
		)

		const page = await runWith(
			GitHubService.use((github) => github.listPullRequestPage({ kind: "pullRequest", mode: "assigned", repository: null, cursor: null, pageSize: 3 })),
			layer,
		)

		expect(page.items.map((item) => item.number)).toEqual([1, 101, 102])
		expect(page.hasNextPage).toBe(true)
		expect(page.endCursor).toBe("team:c2")
	})

	test("assigned page 1 ignores a speculative team error when direct already fills the page", async () => {
		const baseNode = JSON.parse(repositoryPullRequestListResponse).data.repository.pullRequests.nodes[0]
		const runner = Layer.succeed(
			CommandRunner,
			CommandRunner.of({
				run: () => Effect.die("unused"),
				runSchema: <S extends Schema.Top>(schema: S, _command: string, args: readonly string[]) => {
					const query = args.find((arg) => arg.startsWith("query=")) ?? ""
					if (query.includes("edges {")) return Effect.fail("team search failed") as never
					const payload = { data: { search: { nodes: [baseNode], pageInfo: { hasNextPage: true, endCursor: "d1" } } } }
					return Schema.decodeUnknownEffect(schema)(payload) as Effect.Effect<S["Type"], never, S["DecodingServices"]>
				},
			}),
		)

		const page = await runWith(
			GitHubService.use((github) => github.listPullRequestPage({ kind: "pullRequest", mode: "assigned", repository: null, cursor: null, pageSize: 1 })),
			GitHubService.layerNoDeps.pipe(Layer.provide(runner)),
		)

		expect(page.items).toHaveLength(1)
		expect(page.hasNextPage).toBe(true)
		expect(page.endCursor).toBe("d1")
	})

	test("PR list query omits expensive status checks", async () => {
		const recorder: RecordedCall[] = []
		const search = JSON.parse(repositoryPullRequestListResponse).data.repository.pullRequests
		const layer = GitHubService.layerNoDeps.pipe(Layer.provide(fakeCommandRunner(JSON.stringify({ data: { search } }), recorder)))
		const page = await runWith(
			GitHubService.use((github) => github.listPullRequestPage({ kind: "pullRequest", mode: "authored", repository: null, cursor: null, pageSize: 1 })),
			layer,
		)

		expect(page.items).toHaveLength(1)
		expect(page.items[0]!.checkStatus).toBe("none")
		const call = operationCall(recorder)
		const queryArg = call.args.find((arg) => arg.startsWith("query=")) ?? ""
		expect(queryArg).not.toContain("statusCheckRollup")
		expect(queryArg).not.toContain("contexts(first: 100)")
		expect(call.args).toContain("first=1")
	})

	test("classifies GitHub rate limit errors", () => {
		expect(classifyGitHubRateLimit("graphql_rate_limit: API rate limit already exceeded")).toBe("graphql")
		expect(classifyGitHubRateLimit("You have exceeded a secondary rate limit")).toBe("secondary")
		expect(isGitHubRateLimitError({ detail: "API rate limit already exceeded for user ID 1." })).toBe(true)
		expect(isGitHubRateLimitError({ detail: "Repository not found" })).toBe(false)
	})

	test("loads large repository label sets for the label picker", async () => {
		const recorder: RecordedCall[] = []
		const layer = GitHubService.layerNoDeps.pipe(Layer.provide(fakeCommandRunner("[]", recorder)))
		await runWith(
			GitHubService.use((github) => github.listRepoLabels("owner/repo")),
			layer,
		)

		expect(operationCall(recorder).args).toContain("1000")
	})
})

test("comments include submitted written reviews, skipping empty approvals and drafts", async () => {
	const calls: RecordedCall[] = []
	const review = {
		id: 7,
		user: { login: "alex" },
		body: "Please add a test",
		submitted_at: "2026-01-02T00:00:00Z",
		html_url: "https://github.com/owner/repo/pull/1#pullrequestreview-7",
	}
	const runner = fakeCommandRunner(
		(args) =>
			args.at(-1)?.endsWith("/reviews")
				? JSON.stringify([
						[review],
						[
							{ ...review, id: 8, body: " " },
							{ ...review, id: 9, submitted_at: null },
						],
					])
				: "[[]]",
		calls,
	)
	const comments = await runWith(
		GitHubService.use((github) => github.listPullRequestComments("owner/repo", 1)),
		GitHubService.layerNoDeps.pipe(Layer.provide(runner)),
	)
	expect(comments).toEqual([{ _tag: "review-body", id: "review:7", author: "alex", body: review.body, createdAt: new Date(review.submitted_at), url: review.html_url }])
	expect(calls.filter((call) => call.args.includes("--paginate"))).toHaveLength(3)
})

describe("GitHubService comment edit/delete", () => {
	test("editPullRequestIssueComment PATCHes the issue comments endpoint", async () => {
		const recorder: RecordedCall[] = []
		const layer = GitHubService.layerNoDeps.pipe(Layer.provide(fakeCommandRunner(baseIssueResponse, recorder)))
		const updated = await runWith(
			GitHubService.use((github) => github.editPullRequestIssueComment("owner/repo", "9001", "Updated body")),
			layer,
		)

		expect(updated._tag).toBe("comment")
		expect(updated.body).toBe("Updated body")
		expect(updated.id).toBe("9001")
		const call = operationCall(recorder)
		expect(call.command).toBe("gh")
		expect(call.args).toEqual(["api", "--method", "PATCH", "repos/owner/repo/issues/comments/9001", "-f", "body=Updated body"])
	})

	test("editReviewComment PATCHes the pulls comments endpoint", async () => {
		const recorder: RecordedCall[] = []
		const layer = GitHubService.layerNoDeps.pipe(Layer.provide(fakeCommandRunner(baseReviewResponse, recorder)))
		const updated = await runWith(
			GitHubService.use((github) => github.editReviewComment("owner/repo", "7777", "Updated review body")),
			layer,
		)

		expect(updated._tag).toBe("review-comment")
		expect(updated.body).toBe("Updated review body")
		expect(operationCall(recorder).args).toEqual(["api", "--method", "PATCH", "repos/owner/repo/pulls/comments/7777", "-f", "body=Updated review body"])
	})

	test("deletePullRequestIssueComment DELETEs the issue comments endpoint", async () => {
		const recorder: RecordedCall[] = []
		const layer = GitHubService.layerNoDeps.pipe(Layer.provide(fakeCommandRunner("", recorder)))
		await runWith(
			GitHubService.use((github) => github.deletePullRequestIssueComment("owner/repo", "9001")),
			layer,
		)

		expect(operationCall(recorder).args).toEqual(["api", "--method", "DELETE", "repos/owner/repo/issues/comments/9001"])
	})

	test("deleteReviewComment DELETEs the pulls comments endpoint", async () => {
		const recorder: RecordedCall[] = []
		const layer = GitHubService.layerNoDeps.pipe(Layer.provide(fakeCommandRunner("", recorder)))
		await runWith(
			GitHubService.use((github) => github.deleteReviewComment("owner/repo", "7777")),
			layer,
		)

		expect(operationCall(recorder).args).toEqual(["api", "--method", "DELETE", "repos/owner/repo/pulls/comments/7777"])
	})
})
