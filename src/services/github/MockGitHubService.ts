import { Effect, Layer } from "effect"
import type {
	CheckItem,
	CreatePullRequestCommentInput,
	MergeQueueEntryState,
	MergeQueueTarget,
	Mergeable,
	PullRequestComment,
	PullRequestItem,
	PullRequestMergeInfo,
	PullRequestQueueMode,
	PullRequestReviewComment,
	ReviewStatus,
} from "../../features/pullRequests/model/domain.js"
import type { ItemListInput } from "../../features/pullRequests/model/query.js"
import { mergeInfoFromPullRequest } from "../../features/pullRequests/model/mergeActions.js"
import { mockAuthor, mockBody, mockLabels, mockPullRequestBranch, mockPullRequestTitle } from "./mockData.js"
import { mockWorkflowRunDetails, mockWorkflowRuns } from "./mockRuns.js"
import { GitHubService } from "./GitHubService.js"
import { loadMockFixtureSnapshot } from "./mockFixtures.js"

export interface MockOptions {
	readonly prCount: number
	readonly repoCount?: number
	readonly repository?: string | null
	readonly repositories?: readonly string[]
	readonly username?: string
	readonly seed?: number
}

const REVIEW_CYCLE: readonly ReviewStatus[] = ["approved", "changes", "review", "none", "draft"]
const MERGEABLE_CYCLE: readonly Mergeable[] = ["mergeable", "conflicting", "unknown"]
const MERGE_QUEUE_STATE_CYCLE: readonly MergeQueueEntryState[] = ["mergeable", "awaiting_checks", "queued", "locked", "unmergeable"]
const MOCK_REPOSITORIES = ["mock-org/repo-0", "mock-org/repo-1", "mock-org/repo-2", "mock-org/repo-3"] as const

const mockRepository = (index: number, primaryRepository: string | null) =>
	index === 0 && primaryRepository ? primaryRepository : (MOCK_REPOSITORIES[index % MOCK_REPOSITORIES.length] ?? `mock-org/repo-${index}`)

const synthCheckSummary = (passed: number, total: number): Pick<PullRequestItem, "checkStatus" | "checkSummary" | "checks"> => {
	const checks: readonly CheckItem[] = Array.from({ length: total }, (_, index) => ({
		name: `check-${index}`,
		status: "completed",
		conclusion: index < passed ? "success" : "failure",
	}))
	if (total === 0) return { checkStatus: "none", checkSummary: null, checks: [] }
	if (passed === total) return { checkStatus: "passing", checkSummary: `${passed}/${total}`, checks }
	return { checkStatus: "failing", checkSummary: `${passed}/${total}`, checks }
}

const buildPullRequest = (index: number, options: Required<MockOptions>): PullRequestItem => {
	const repoIndex = index % options.repoCount
	const repository = options.repositories[repoIndex % options.repositories.length] ?? mockRepository(repoIndex, options.repository)
	const number = 1000 + index
	const total = 8 + (index % 5)
	const passed = total - (index % 3 === 0 ? 1 : 0)
	const review = REVIEW_CYCLE[index % REVIEW_CYCLE.length]!
	const createdAt = new Date(Date.now() - index * 86_400_000)
	const updatedAt = new Date(Date.now() - index * 3_600_000)

	return {
		repository,
		inbox: { direct: index % 2 === 0, assignees: index % 2 === 0 ? [options.username] : [], reviewers: index % 2 === 0 ? [] : ["mock-org/team"], feedback: "yes", commentCount: 3 },
		author: index % 4 === 0 ? options.username : mockAuthor(index),
		headRefOid: `deadbeef${index.toString(16).padStart(8, "0")}`,
		headRefName: mockPullRequestBranch(index),
		baseRefName: index % 9 === 0 ? "release" : "main",
		defaultBranchName: "main",
		number,
		title: mockPullRequestTitle(index),
		body: mockBody(index),
		labels: mockLabels(index),
		additions: 10 + index,
		deletions: 5 + (index % 11),
		changedFiles: 1 + (index % 7),
		state: "open",
		reviewStatus: review,
		...synthCheckSummary(passed, total),
		autoMergeEnabled: index % 11 === 0,
		detailLoaded: true,
		createdAt,
		updatedAt,
		closedAt: null,
		url: `https://github.com/${repository}/pull/${number}`,
	}
}

export const buildMockPullRequests = (options: MockOptions): readonly PullRequestItem[] => {
	const resolved: Required<MockOptions> = {
		prCount: options.prCount,
		repoCount: options.repoCount ?? 4,
		repository: options.repository ?? null,
		repositories: options.repositories ?? [],
		username: options.username ?? "mock-user",
		seed: options.seed ?? 0,
	}
	return Array.from({ length: resolved.prCount }, (_, index) => buildPullRequest(index, resolved))
}

const filterByView = (mode: PullRequestQueueMode, source: readonly PullRequestItem[], username: string, strictUserScope: boolean) => {
	if (!strictUserScope) return source
	if (mode === "authored") return source.filter((item) => item.author === username)
	if (mode === "mergeQueue") return source.filter((item) => item.mergeQueue !== undefined)
	return source.filter((item) => item.author !== username && item.reviewStatus === "changes")
}

const buildMockMergeQueueEntries = (targets: readonly MergeQueueTarget[], username: string, dequeuedKeys: ReadonlySet<string>): readonly PullRequestItem[] => {
	const activeTargets = targets.slice(0, 2)
	const entries: PullRequestItem[] = []
	activeTargets.forEach((target, targetIndex) => {
		const count = targetIndex === 0 ? 3 : 2
		const branch = target.branch ?? "main"
		let position = 0
		for (let slot = 0; slot < count; slot++) {
			const number = 2000 + targetIndex * 10 + slot
			const key = `${target.repository}#${number}`
			if (dequeuedKeys.has(key)) continue
			position += 1
			const stateIndex = (targetIndex * 3 + slot) % MERGE_QUEUE_STATE_CYCLE.length
			const state = MERGE_QUEUE_STATE_CYCLE[stateIndex]!
			const author = targetIndex === 0 && slot === 1 ? username : mockAuthor(targetIndex * 5 + slot + 1)
			const checkInfo =
				state === "mergeable"
					? synthCheckSummary(6, 6)
					: state === "unmergeable"
						? synthCheckSummary(5, 6)
						: {
								checkStatus: "pending" as const,
								checkSummary: "checks 4/6",
								checks: [
									{ name: "build", status: "completed" as const, conclusion: "success" as const },
									{ name: "test", status: "in_progress" as const, conclusion: null },
								],
							}
			const minutesAgo = (count - slot) * 4 + targetIndex * 2
			entries.push({
				repository: target.repository,
				inbox: { direct: author === username, assignees: [author], reviewers: [], feedback: "none", commentCount: 1 },
				author,
				headRefOid: `queued${targetIndex}${slot}000000`,
				headRefName: mockPullRequestBranch(20 + targetIndex * 10 + slot),
				baseRefName: branch,
				defaultBranchName: "main",
				number,
				title: mockPullRequestTitle(20 + targetIndex * 10 + slot),
				body: mockBody(20 + targetIndex * 10 + slot),
				labels: mockLabels(slot),
				additions: 24 + slot * 11,
				deletions: 7 + slot * 3,
				changedFiles: 2 + slot,
				state: "open",
				reviewStatus: "approved",
				...checkInfo,
				autoMergeEnabled: false,
				mergeQueue: {
					id: `MQE_${target.repository}_${number}`,
					pullRequestId: `PR_${target.repository}_${number}`,
					branch,
					position,
					state,
					enqueuedAt: new Date(Date.now() - minutesAgo * 60_000),
					estimatedTimeToMergeSeconds: position * 240,
					enqueuer: author,
				},
				detailLoaded: true,
				createdAt: new Date(Date.now() - (slot + 1) * 86_400_000),
				updatedAt: new Date(Date.now() - minutesAgo * 60_000),
				closedAt: null,
				url: `https://github.com/${target.repository}/pull/${number}`,
			})
		}
	})
	return entries
}

const slicePage = <T>(source: readonly T[], cursor: string | null, pageSize: number): { items: readonly T[]; endCursor: string | null; hasNextPage: boolean } => {
	const start = cursor ? Number.parseInt(cursor, 10) : 0
	const safeStart = Number.isFinite(start) && start >= 0 ? start : 0
	const safePageSize = Math.max(1, Math.min(100, pageSize))
	const end = Math.min(source.length, safeStart + safePageSize)
	return { items: source.slice(safeStart, end), endCursor: end > safeStart ? String(end) : null, hasNextPage: end < source.length }
}

const mockDiff = `diff --git a/src/mockDiff.ts b/src/mockDiff.ts
--- a/src/mockDiff.ts
+++ b/src/mockDiff.ts
@@ -1,6 +1,6 @@
 export const before = true
-const oldOne = 1
+const newOne = 1
-  sameName()
+	sameName()
-const oldTwo = 2
+const newTwo = 2
 export const after = true`

const uniqueLabels = (items: readonly { readonly labels: readonly { readonly name: string; readonly color: string | null }[] }[]) => {
	const byName = new Map<string, { readonly name: string; readonly color: string | null }>()
	for (const item of items) {
		for (const label of item.labels) {
			const key = label.name.toLowerCase()
			if (!byName.has(key)) byName.set(key, label)
		}
	}
	return [...byName.values()].sort((left, right) => left.name.localeCompare(right.name))
}

export const MockGitHubService = {
	layer: (options: MockOptions) => {
		const fixture = loadMockFixtureSnapshot()
		const strictUserScope = fixture !== null
		const username = options.username ?? "mock-user"
		const items = fixture ? fixture.pullRequests.slice(0, options.prCount) : buildMockPullRequests(options)
		const userItems = fixture
			? buildMockPullRequests({
					prCount: Math.max(8, Math.min(24, Math.ceil(options.prCount / 8))),
					repoCount: options.repoCount ?? 4,
					repository: null,
					...(options.repositories ? { repositories: options.repositories } : {}),
					username,
				})
			: items.map((item) => ({ ...item, author: username }))
		const dequeuedKeys = new Set<string>()
		let lastQueueEntries: readonly PullRequestItem[] = []
		const fixturePullRequestsByKey = new Map(fixture?.pullRequests.map((item) => [`${item.repository}#${item.number}`, item]))
		const fixturePullRequest = (repository: string, number: number) => fixturePullRequestsByKey.get(`${repository}#${number}`) ?? null
		const findPullRequest = (repository: string, number: number) =>
			[...lastQueueEntries, ...items, ...userItems].find((item) => item.repository === repository && item.number === number) ?? items[0]!
		const labelsForRepository = (repository: string) => uniqueLabels(items.filter((item) => item.repository === repository))
		const comments = (repository: string, number: number): readonly PullRequestComment[] => [
			{
				_tag: "comment",
				id: `mock-comment:${repository}:${number}:1`,
				author: "mock-reviewer",
				body: `Top-level discussion for #${number}. This should appear after the summary with its own separator.`,
				createdAt: new Date(Date.now() - 3_600_000),
				url: null,
			},
			{
				_tag: "review-comment",
				id: `mock-review:${repository}:${number}:1`,
				author: "mock-reviewer",
				body: "Inline review comment rendered in the same comments stream.",
				createdAt: new Date(Date.now() - 1_800_000),
				url: null,
				path: "src/App.tsx",
				line: 42,
				side: "RIGHT",
				inReplyTo: null,
			},
			{
				_tag: "review-comment",
				id: `mock-review:${repository}:${number}:2`,
				author: "another-reviewer",
				body: "Threaded reply on the same line — should render indented.",
				createdAt: new Date(Date.now() - 1_200_000),
				url: null,
				path: "src/App.tsx",
				line: 42,
				side: "RIGHT",
				inReplyTo: `mock-review:${repository}:${number}:1`,
			},
		]
		const pullRequestComments = (repository: string, number: number): readonly PullRequestComment[] =>
			fixturePullRequest(repository, number)?.comments ?? comments(repository, number)
		const reviewComments = (repository: string, number: number): readonly PullRequestReviewComment[] =>
			fixturePullRequest(repository, number)?.reviewComments ??
			pullRequestComments(repository, number).flatMap((comment) =>
				comment._tag === "review-comment"
					? [
							{
								id: comment.id,
								path: comment.path,
								line: comment.line,
								side: comment.side,
								author: comment.author,
								body: comment.body,
								createdAt: comment.createdAt,
								url: comment.url,
								inReplyTo: comment.inReplyTo,
							},
						]
					: [],
			)

		return Layer.succeed(
			GitHubService,
			GitHubService.of({
				getPullRequestDetails: (repository, number) => Effect.succeed(findPullRequest(repository, number)),
				getAuthenticatedUser: () => Effect.succeed(username),
				getPullRequestDiff: (repository, number) => Effect.succeed(fixturePullRequest(repository, number)?.diff ?? mockDiff),
				listWorkflowRunsForCommit: (repository, headSha) => Effect.succeed(mockWorkflowRuns(repository, headSha)),
				getWorkflowRunDetails: (repository, runId) => {
					for (const pr of [...items, ...userItems]) {
						const details = mockWorkflowRunDetails(repository, pr.headRefOid, runId)
						if (details) return Effect.succeed(details)
					}
					// Unknown id (shouldn't happen in mock): fall back to the first PR's first run.
					const firstSha = items[0]?.headRefOid ?? "deadbeef00000000"
					const first = mockWorkflowRuns(repository, firstSha)[0]
					return Effect.succeed(mockWorkflowRunDetails(repository, firstSha, first?.id ?? runId) ?? { ...(first ?? ({} as never)), jobs: [] })
				},
				listPullRequestReviewComments: (repository, number) => Effect.succeed(reviewComments(repository, number)),
				listPullRequestComments: (repository, number) => Effect.succeed(pullRequestComments(repository, number)),
				getPullRequestMergeInfo: (repository, number) => {
					const pr = findPullRequest(repository, number)
					return Effect.succeed({
						...mergeInfoFromPullRequest(pr),
						repository,
						number,
						mergeable: MERGEABLE_CYCLE[number % MERGEABLE_CYCLE.length]!,
						reviewStatus: pr.reviewStatus === "draft" ? "approved" : pr.reviewStatus,
						checkStatus: "passing",
						checkSummary: "10/10",
					} satisfies PullRequestMergeInfo)
				},
				getRepositoryMergeMethods: () => Effect.succeed({ squash: true, merge: true, rebase: true }),
				mergePullRequest: () => Effect.void,
				dequeuePullRequest: (repository, number) =>
					Effect.sync(() => {
						dequeuedKeys.add(`${repository}#${number}`)
					}),
				closePullRequest: () => Effect.void,
				createPullRequestComment: (input: CreatePullRequestCommentInput) =>
					Effect.succeed({
						id: `mock:${Date.now()}`,
						path: input.path,
						line: input.line,
						side: input.side,
						author: username,
						body: input.body,
						createdAt: new Date(),
						url: null,
						inReplyTo: null,
					} satisfies PullRequestReviewComment),
				createPullRequestIssueComment: (_repo, _number, body) =>
					Effect.succeed({
						_tag: "comment" as const,
						id: `mock-issue:${Date.now()}`,
						author: username,
						body,
						createdAt: new Date(),
						url: null,
					}),
				replyToReviewComment: (_repo, _number, inReplyTo, body) =>
					Effect.succeed({
						_tag: "review-comment" as const,
						id: `mock-reply:${inReplyTo}:${Date.now()}`,
						path: "src/App.tsx",
						line: 42,
						side: "RIGHT" as const,
						author: username,
						body,
						createdAt: new Date(),
						url: null,
						inReplyTo,
					}),
				editPullRequestIssueComment: (_repo, commentId, body) =>
					Effect.succeed({
						_tag: "comment" as const,
						id: commentId,
						author: username,
						body,
						createdAt: new Date(),
						url: null,
					}),
				editReviewComment: (_repo, commentId, body) =>
					Effect.succeed({
						_tag: "review-comment" as const,
						id: commentId,
						path: "src/App.tsx",
						line: 42,
						side: "RIGHT" as const,
						author: username,
						body,
						createdAt: new Date(),
						url: null,
						inReplyTo: null,
					}),
				deletePullRequestIssueComment: () => Effect.void,
				deleteReviewComment: () => Effect.void,
				submitPullRequestReview: () => Effect.void,
				toggleDraftStatus: () => Effect.void,
				listRepoLabels: (repository) => Effect.succeed(labelsForRepository(repository)),
				addPullRequestLabel: () => Effect.void,
				removePullRequestLabel: () => Effect.void,
				listMergeQueueEntries: (targets: readonly MergeQueueTarget[]) =>
					Effect.sync(() => {
						lastQueueEntries = buildMockMergeQueueEntries(targets, username, dequeuedKeys)
						return lastQueueEntries
					}),
				listPullRequestPage: (input: ItemListInput<"pullRequest">) => {
					const filtered = filterByView(input.mode, userItems, username, strictUserScope)
					return Effect.succeed(slicePage(filtered, input.cursor, input.pageSize))
				},
			}),
		)
	},
}
