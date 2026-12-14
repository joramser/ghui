import { Context, Effect, Layer, Result, Schema } from "effect"
import { config } from "../config.js"
import {
	type CreatePullRequestCommentInput,
	type MergeQueueTarget,
	type PullRequestComment,
	type PullRequestItem,
	type PullRequestMergeAction,
	type PullRequestMergeInfo,
	type PullRequestReviewComment,
	type RepositoryMergeMethods,
	type SubmitPullRequestReviewInput,
	type WorkflowRun,
	type WorkflowRunDetails,
} from "../../features/pullRequests/model/domain.js"
import { type ItemListInput, searchQualifier } from "../../features/pullRequests/model/query.js"
import { type ItemPage } from "../../item/load.js"
import { mergeActionCliArgs } from "../../features/pullRequests/model/mergeActions.js"
import { CommandError, CommandRunner, commandTelemetryAttributes, type JsonParseError } from "../CommandRunner.js"
import {
	fallbackCreatedComment,
	fallbackEditedReviewComment,
	fallbackReplyComment,
	itemPage,
	parseIssueComment,
	parseIssueComments,
	parseReviewBodies,
	parsePullRequest,
	parsePullRequestComment,
	parsePullRequestComments,
	parsePullRequestFiles,
	parsePullRequestMergeInfo,
	parsePullRequestSummary,
	parseRepositoryMergeMethods,
	parseRepositoryMergeQueueEntries,
	parseRunDetails,
	parseWorkflowRuns,
	pullRequestFilesToPatch,
	reviewCommentAsComment,
	sortComments,
} from "./githubNormalize.js"
import {
	CommentsResponseSchema,
	dequeuePullRequestMutation,
	MergeInfoResponseSchema,
	PullRequestAdminMergeResponseSchema,
	PullRequestCommentSchema,
	pullRequestDetailQuery,
	PullRequestDetailResponseSchema,
	PullRequestFilesResponseSchema,
	pullRequestNodeIdQuery,
	PullRequestNodeIdResponseSchema,
	pullRequestSummarySearchEdgesQuery,
	pullRequestSummarySearchQuery,
	RawPullRequestSummaryNodeSchema,
	RepoLabelsResponseSchema,
	RepositoryMergeMethodsResponseSchema,
	repositoryMergeQueueQuery,
	RepositoryMergeQueueResponseSchema,
	SearchEdgesResponseSchema,
	SearchResponseSchema,
	type SearchResponse,
	ViewerSchema,
	WorkflowRunDetailsSchema,
	WorkflowRunListSchema,
} from "./githubSchemas.js"
import { isGitHubRateLimitError } from "../githubRateLimit.js"
export { isGitHubRateLimitError }

const repositoryParts = (repository: string) => {
	const [owner, name] = repository.split("/")
	return owner && name ? { owner, name } : null
}

export type GitHubError = CommandError | JsonParseError | Schema.SchemaError

const REVIEW_EVENT_CLI_FLAG = {
	COMMENT: "--comment",
	APPROVE: "--approve",
	REQUEST_CHANGES: "--request-changes",
} as const satisfies Record<SubmitPullRequestReviewInput["event"], string>

export class GitHubService extends Context.Service<
	GitHubService,
	{
		readonly listPullRequestPage: (input: ItemListInput<"pullRequest">) => Effect.Effect<ItemPage<PullRequestItem>, GitHubError>
		readonly listMergeQueueEntries: (targets: readonly MergeQueueTarget[]) => Effect.Effect<readonly PullRequestItem[], GitHubError>
		readonly getPullRequestDetails: (repository: string, number: number) => Effect.Effect<PullRequestItem, GitHubError>
		readonly getAuthenticatedUser: () => Effect.Effect<string, GitHubError>
		readonly getPullRequestDiff: (repository: string, number: number) => Effect.Effect<string, GitHubError>
		readonly listWorkflowRunsForCommit: (repository: string, headSha: string) => Effect.Effect<readonly WorkflowRun[], GitHubError>
		readonly getWorkflowRunDetails: (repository: string, runId: number) => Effect.Effect<WorkflowRunDetails, GitHubError>
		readonly listPullRequestReviewComments: (repository: string, number: number) => Effect.Effect<readonly PullRequestReviewComment[], GitHubError>
		readonly listPullRequestComments: (repository: string, number: number) => Effect.Effect<readonly PullRequestComment[], GitHubError>
		readonly getPullRequestMergeInfo: (repository: string, number: number) => Effect.Effect<PullRequestMergeInfo, GitHubError>
		readonly getRepositoryMergeMethods: (repository: string) => Effect.Effect<RepositoryMergeMethods, GitHubError>
		readonly mergePullRequest: (repository: string, number: number, action: PullRequestMergeAction) => Effect.Effect<void, CommandError>
		readonly dequeuePullRequest: (repository: string, number: number, pullRequestId?: string | null) => Effect.Effect<void, GitHubError>
		readonly closePullRequest: (repository: string, number: number) => Effect.Effect<void, CommandError>
		readonly createPullRequestComment: (input: CreatePullRequestCommentInput) => Effect.Effect<PullRequestReviewComment, GitHubError>
		readonly createPullRequestIssueComment: (repository: string, number: number, body: string) => Effect.Effect<PullRequestComment, GitHubError>
		readonly replyToReviewComment: (repository: string, number: number, inReplyTo: string, body: string) => Effect.Effect<PullRequestComment, GitHubError>
		readonly editPullRequestIssueComment: (repository: string, commentId: string, body: string) => Effect.Effect<PullRequestComment, GitHubError>
		readonly editReviewComment: (repository: string, commentId: string, body: string) => Effect.Effect<PullRequestComment, GitHubError>
		readonly deletePullRequestIssueComment: (repository: string, commentId: string) => Effect.Effect<void, CommandError>
		readonly deleteReviewComment: (repository: string, commentId: string) => Effect.Effect<void, CommandError>
		readonly submitPullRequestReview: (input: SubmitPullRequestReviewInput) => Effect.Effect<void, CommandError>
		readonly toggleDraftStatus: (repository: string, number: number, isDraft: boolean) => Effect.Effect<void, CommandError>
		readonly listRepoLabels: (repository: string) => Effect.Effect<readonly { readonly name: string; readonly color: string | null }[], GitHubError>
		readonly addPullRequestLabel: (repository: string, number: number, label: string) => Effect.Effect<void, CommandError>
		readonly removePullRequestLabel: (repository: string, number: number, label: string) => Effect.Effect<void, CommandError>
	}
>()("ghui/GitHubService") {
	static readonly layerNoDeps = Layer.effect(
		GitHubService,
		Effect.gen(function* () {
			const command = yield* CommandRunner

			const githubApiAttributes = (label: string, args: readonly string[]) => ({
				...commandTelemetryAttributes("gh", args),
				"github.operation": label,
			})

			const ghJson = <S extends Schema.Top>(label: string, schema: S, args: readonly string[]) =>
				command.runSchema(schema, "gh", args).pipe(Effect.withSpan(`GitHubService.${label}`, { attributes: githubApiAttributes(label, args) }))

			const ghVoid = (label: string, args: readonly string[]) =>
				command.run("gh", args).pipe(Effect.withSpan(`GitHubService.${label}`, { attributes: githubApiAttributes(label, args) }), Effect.asVoid)

			const searchPullRequestPage = (input: ItemListInput<"pullRequest">, assignmentPhase?: "direct" | "team") =>
				Effect.gen(function* () {
					const args = [
						"api",
						"graphql",
						"-f",
						`query=${pullRequestSummarySearchQuery}`,
						"-F",
						`searchQuery=${searchQualifier(input, assignmentPhase)}`,
						"-F",
						`first=${input.pageSize}`,
						...(input.cursor ? ["-F", `after=${input.cursor}`] : []),
					] as const
					const response: SearchResponse<typeof RawPullRequestSummaryNodeSchema.Type> = yield* ghJson(
						"listPullRequestSearchPage",
						SearchResponseSchema(RawPullRequestSummaryNodeSchema),
						args,
					)
					return itemPage(response.data.search, parsePullRequestSummary)
				})

			const pullRequestSearchEdgesResponseSchema = SearchEdgesResponseSchema(RawPullRequestSummaryNodeSchema)
			const searchPullRequestEdgesPage = (input: ItemListInput<"pullRequest">, assignmentPhase: "team") =>
				Effect.gen(function* () {
					const args = [
						"api",
						"graphql",
						"-f",
						`query=${pullRequestSummarySearchEdgesQuery}`,
						"-F",
						`searchQuery=${searchQualifier(input, assignmentPhase)}`,
						"-F",
						`first=${input.pageSize}`,
						...(input.cursor ? ["-F", `after=${input.cursor}`] : []),
					] as const
					const response = yield* ghJson("listPullRequestSearchPage", pullRequestSearchEdgesResponseSchema, args)
					const connection = response.data.search
					return {
						edges: connection.edges.flatMap((edge) => (edge?.node ? [{ cursor: edge.cursor, item: parsePullRequestSummary(edge.node) }] : [])),
						endCursor: connection.pageInfo.endCursor,
						hasNextPage: connection.pageInfo.hasNextPage && connection.pageInfo.endCursor !== null,
					}
				})
			const listPullRequestPage = Effect.fn("GitHubService.listPullRequestPage")(function* (input: ItemListInput<"pullRequest">) {
				const pageSize = Math.max(1, Math.min(100, input.pageSize))
				if (input.mode !== "assigned") return yield* searchPullRequestPage({ ...input, pageSize })
				// Finish direct assignments before spending any of the page budget on teams.
				const teamPrefix = "team:"
				if (input.cursor === null) {
					// On page 1, run direct and team searches concurrently so the common case
					// (direct.length < pageSize) pays max(direct, team) instead of direct + team.
					const [direct, teamOutcome] = yield* Effect.all(
						[searchPullRequestPage({ ...input, pageSize }, "direct"), Effect.result(searchPullRequestEdgesPage({ ...input, pageSize }, "team"))],
						{ concurrency: "unbounded" },
					)
					if (direct.hasNextPage) return direct
					const items = direct.items
					if (items.length === pageSize) {
						const hasTeamItems = Result.isSuccess(teamOutcome) ? teamOutcome.success.edges.length > 0 || teamOutcome.success.hasNextPage : true
						return { items, hasNextPage: hasTeamItems, endCursor: hasTeamItems ? teamPrefix : null }
					}
					if (Result.isFailure(teamOutcome)) return yield* Effect.fail(teamOutcome.failure)
					const team = teamOutcome.success
					const remaining = pageSize - items.length
					const sliced = team.edges.slice(0, remaining)
					const hasMoreTeam = team.edges.length > remaining || team.hasNextPage
					const teamEndCursor = team.edges.length > remaining ? (sliced.at(-1)?.cursor ?? null) : team.endCursor
					return {
						items: [...items, ...sliced.map((edge) => edge.item)],
						hasNextPage: hasMoreTeam && teamEndCursor !== null,
						endCursor: teamEndCursor ? teamPrefix + teamEndCursor : null,
					}
				}
				const teamOnly = input.cursor.startsWith(teamPrefix)
				const direct = teamOnly ? null : yield* searchPullRequestPage({ ...input, pageSize }, "direct")
				if (direct?.hasNextPage) return direct
				const items = direct?.items ?? []
				if (items.length === pageSize) return { items, hasNextPage: true, endCursor: teamPrefix }
				const team = yield* searchPullRequestPage({ ...input, pageSize: pageSize - items.length, cursor: teamOnly ? input.cursor.slice(teamPrefix.length) || null : null }, "team")
				return { ...team, items: [...items, ...team.items], endCursor: team.endCursor ? teamPrefix + team.endCursor : null }
			})

			const listMergeQueueEntries = Effect.fn("GitHubService.listMergeQueueEntries")(function* (targets: readonly MergeQueueTarget[]) {
				if (targets.length === 0) return []
				const fetchTarget = (target: MergeQueueTarget) =>
					Effect.gen(function* () {
						const repo = repositoryParts(target.repository)
						if (!repo) return [] as readonly PullRequestItem[]
						const args = [
							"api",
							"graphql",
							"-f",
							`query=${repositoryMergeQueueQuery}`,
							"-F",
							`owner=${repo.owner}`,
							"-F",
							`name=${repo.name}`,
							...(target.branch ? ["-F", `branch=${target.branch}`] : []),
						] as const
						const response = yield* ghJson("listRepositoryMergeQueue", RepositoryMergeQueueResponseSchema, args)
						return parseRepositoryMergeQueueEntries(response, target.branch)
					})
				const outcomes = yield* Effect.all(
					targets.map((target) => Effect.result(fetchTarget(target))),
					{ concurrency: 4 },
				)
				const entries: PullRequestItem[] = []
				const seenUrls = new Set<string>()
				let succeeded = 0
				let firstFailure: GitHubError | null = null
				for (const outcome of outcomes) {
					if (Result.isFailure(outcome)) {
						if (isGitHubRateLimitError(outcome.failure)) return yield* Effect.fail(outcome.failure)
						if (firstFailure === null) firstFailure = outcome.failure
						continue
					}
					succeeded += 1
					for (const item of outcome.success) {
						if (seenUrls.has(item.url)) continue
						seenUrls.add(item.url)
						entries.push(item)
					}
				}
				if (succeeded === 0 && firstFailure !== null) return yield* Effect.fail(firstFailure)
				return entries
			})

			const getPullRequestDetails = Effect.fn("GitHubService.getPullRequestDetails")(function* (repository: string, number: number) {
				const repo = repositoryParts(repository)
				if (!repo) {
					return yield* new CommandError({ command: "gh", args: [], detail: `Invalid repository: ${repository}`, cause: repository })
				}

				const response = yield* command.runSchema(PullRequestDetailResponseSchema, "gh", [
					"api",
					"graphql",
					"-f",
					`query=${pullRequestDetailQuery}`,
					"-F",
					`owner=${repo.owner}`,
					"-F",
					`name=${repo.name}`,
					"-F",
					`number=${number}`,
				])
				const pullRequest = response.data.repository?.pullRequest
				if (!pullRequest) {
					return yield* new CommandError({ command: "gh", args: [], detail: `Pull request not found: ${repository}#${number}`, cause: `${repository}#${number}` })
				}
				return parsePullRequest(pullRequest)
			})

			const authenticatedUser = yield* ghJson("getAuthenticatedUser", ViewerSchema, ["api", "user"]).pipe(
				Effect.map((viewer) => viewer.login),
				Effect.cachedWithTTL("5 minutes"),
			)
			const getAuthenticatedUser = () => authenticatedUser

			const getPullRequestDiff = (repository: string, number: number) =>
				ghJson("getPullRequestDiff", PullRequestFilesResponseSchema, ["api", "--paginate", "--slurp", `repos/${repository}/pulls/${number}/files`]).pipe(
					Effect.map((response) => pullRequestFilesToPatch(parsePullRequestFiles(response))),
				)

			const RUN_LIST_FIELDS = "databaseId,number,attempt,workflowName,name,displayTitle,event,headBranch,headSha,status,conclusion,url,createdAt,startedAt,updatedAt"

			const listWorkflowRunsForCommit = (repository: string, headSha: string) =>
				ghJson("listWorkflowRunsForCommit", WorkflowRunListSchema, [
					"run",
					"list",
					"--repo",
					repository,
					"--commit",
					headSha,
					"--limit",
					String(config.runFetchLimit),
					"--json",
					RUN_LIST_FIELDS,
				]).pipe(Effect.map(parseWorkflowRuns))

			const getWorkflowRunDetails = (repository: string, runId: number) =>
				ghJson("getWorkflowRunDetails", WorkflowRunDetailsSchema, ["run", "view", String(runId), "--repo", repository, "--json", `${RUN_LIST_FIELDS},jobs`]).pipe(
					Effect.map(parseRunDetails),
				)

			const listPullRequestReviewComments = (repository: string, number: number) =>
				ghJson("listPullRequestReviewComments", CommentsResponseSchema, ["api", "--paginate", "--slurp", `repos/${repository}/pulls/${number}/comments`]).pipe(
					Effect.map(parsePullRequestComments),
				)

			const listPullRequestComments = Effect.fn("GitHubService.listPullRequestComments")(function* (repository: string, number: number) {
				const [issueComments, reviewComments, reviews] = yield* Effect.all(
					[
						ghJson("listPullRequestIssueComments", CommentsResponseSchema, ["api", "--paginate", "--slurp", `repos/${repository}/issues/${number}/comments`]).pipe(
							Effect.map(parseIssueComments),
						),
						listPullRequestReviewComments(repository, number).pipe(Effect.map((comments) => comments.map(reviewCommentAsComment))),
						ghJson("listPullRequestReviews", CommentsResponseSchema, ["api", "--paginate", "--slurp", `repos/${repository}/pulls/${number}/reviews`]).pipe(
							Effect.map(parseReviewBodies),
						),
					],
					{ concurrency: "unbounded" },
				)

				return sortComments([...issueComments, ...reviewComments, ...reviews])
			})

			const getPullRequestMergeInfo = Effect.fn("GitHubService.getPullRequestMergeInfo")(function* (repository: string, number: number) {
				const info = yield* ghJson("getPullRequestMergeInfo", MergeInfoResponseSchema, [
					"pr",
					"view",
					String(number),
					"--repo",
					repository,
					"--json",
					"number,title,state,isDraft,mergeable,reviewDecision,autoMergeRequest,statusCheckRollup",
				])
				const repo = repositoryParts(repository)
				const adminInfo = repo
					? yield* ghJson("getPullRequestAdminMergeInfo", PullRequestAdminMergeResponseSchema, [
							"api",
							"graphql",
							"-F",
							`owner=${repo.owner}`,
							"-F",
							`name=${repo.name}`,
							"-F",
							`number=${number}`,
							"-f",
							"query=query($owner: String!, $name: String!, $number: Int!) { repository(owner: $owner, name: $name) { pullRequest(number: $number) { viewerCanMergeAsAdmin mergeQueue { id } } } }",
						])
					: null

				return parsePullRequestMergeInfo(
					repository,
					info,
					adminInfo?.data.repository.pullRequest?.viewerCanMergeAsAdmin ?? false,
					Boolean(adminInfo?.data.repository.pullRequest?.mergeQueue),
				)
			})

			const getRepositoryMergeMethods = Effect.fn("GitHubService.getRepositoryMergeMethods")(function* (repository: string) {
				const response = yield* ghJson("getRepositoryMergeMethods", RepositoryMergeMethodsResponseSchema, [
					"repo",
					"view",
					repository,
					"--json",
					"squashMergeAllowed,mergeCommitAllowed,rebaseMergeAllowed",
				])
				return parseRepositoryMergeMethods(response)
			})

			const mergePullRequest = (repository: string, number: number, action: PullRequestMergeAction) =>
				ghVoid("mergePullRequest", ["pr", "merge", String(number), "--repo", repository, ...mergeActionCliArgs(action)])

			const dequeuePullRequest = Effect.fn("GitHubService.dequeuePullRequest")(function* (repository: string, number: number, pullRequestId?: string | null) {
				let id = pullRequestId?.trim() || null
				if (!id) {
					const repo = repositoryParts(repository)
					if (!repo) {
						return yield* new CommandError({ command: "gh", args: [], detail: `Invalid repository: ${repository}`, cause: repository })
					}
					const response = yield* ghJson("getPullRequestNodeId", PullRequestNodeIdResponseSchema, [
						"api",
						"graphql",
						"-f",
						`query=${pullRequestNodeIdQuery}`,
						"-F",
						`owner=${repo.owner}`,
						"-F",
						`name=${repo.name}`,
						"-F",
						`number=${number}`,
					])
					id = response.data.repository?.pullRequest?.id ?? null
					if (!id) {
						return yield* new CommandError({ command: "gh", args: [], detail: `Pull request not found: ${repository}#${number}`, cause: `${repository}#${number}` })
					}
				}
				yield* ghVoid("dequeuePullRequest", ["api", "graphql", "-f", `query=${dequeuePullRequestMutation}`, "-F", `id=${id}`])
			})

			const closePullRequest = (repository: string, number: number) => ghVoid("closePullRequest", ["pr", "close", String(number), "--repo", repository])

			const createPullRequestIssueComment = Effect.fn("GitHubService.createPullRequestIssueComment")(function* (repository: string, number: number, body: string) {
				const response = yield* command.runSchema(PullRequestCommentSchema, "gh", [
					"api",
					"--method",
					"POST",
					`repos/${repository}/issues/${number}/comments`,
					"-f",
					`body=${body}`,
				])
				return parseIssueComment(response)
			})

			const replyToReviewComment = Effect.fn("GitHubService.replyToReviewComment")(function* (repository: string, number: number, inReplyTo: string, body: string) {
				const response = yield* command.runSchema(PullRequestCommentSchema, "gh", [
					"api",
					"--method",
					"POST",
					`repos/${repository}/pulls/${number}/comments/${inReplyTo}/replies`,
					"-f",
					`body=${body}`,
				])
				const review = parsePullRequestComment(response)
				if (!review) return fallbackReplyComment(inReplyTo, body)
				return reviewCommentAsComment({ ...review, inReplyTo: review.inReplyTo ?? inReplyTo })
			})

			const createPullRequestComment = Effect.fn("GitHubService.createPullRequestComment")(function* (input: CreatePullRequestCommentInput) {
				const response = yield* command.runSchema(PullRequestCommentSchema, "gh", [
					"api",
					"--method",
					"POST",
					`repos/${input.repository}/pulls/${input.number}/comments`,
					"-f",
					`body=${input.body}`,
					"-f",
					`commit_id=${input.commitId}`,
					"-f",
					`path=${input.path}`,
					"-F",
					`line=${input.line}`,
					"-f",
					`side=${input.side}`,
					...(input.startLine === undefined ? [] : ["-F", `start_line=${input.startLine}`, "-f", `start_side=${input.startSide ?? input.side}`]),
				])
				return parsePullRequestComment(response) ?? fallbackCreatedComment(input)
			})

			const editPullRequestIssueComment = Effect.fn("GitHubService.editPullRequestIssueComment")(function* (repository: string, commentId: string, body: string) {
				const response = yield* command.runSchema(PullRequestCommentSchema, "gh", [
					"api",
					"--method",
					"PATCH",
					`repos/${repository}/issues/comments/${commentId}`,
					"-f",
					`body=${body}`,
				])
				return parseIssueComment(response)
			})

			const editReviewComment = Effect.fn("GitHubService.editReviewComment")(function* (repository: string, commentId: string, body: string) {
				const response = yield* command.runSchema(PullRequestCommentSchema, "gh", [
					"api",
					"--method",
					"PATCH",
					`repos/${repository}/pulls/comments/${commentId}`,
					"-f",
					`body=${body}`,
				])
				const review = parsePullRequestComment(response)
				if (!review) return fallbackEditedReviewComment(commentId, body)
				return reviewCommentAsComment(review)
			})

			const deletePullRequestIssueComment = (repository: string, commentId: string) =>
				ghVoid("deletePullRequestIssueComment", ["api", "--method", "DELETE", `repos/${repository}/issues/comments/${commentId}`])

			const deleteReviewComment = (repository: string, commentId: string) =>
				ghVoid("deleteReviewComment", ["api", "--method", "DELETE", `repos/${repository}/pulls/comments/${commentId}`])

			const submitPullRequestReview = (input: SubmitPullRequestReviewInput) =>
				ghVoid("submitPullRequestReview", ["pr", "review", String(input.number), "--repo", input.repository, REVIEW_EVENT_CLI_FLAG[input.event], "--body", input.body])

			const toggleDraftStatus = (repository: string, number: number, isDraft: boolean) =>
				ghVoid("toggleDraftStatus", ["pr", "ready", String(number), "--repo", repository, ...(isDraft ? [] : ["--undo"])])

			const listRepoLabels = (repository: string) =>
				ghJson("listRepoLabels", RepoLabelsResponseSchema, ["label", "list", "--repo", repository, "--json", "name,color", "--limit", "1000"]).pipe(
					Effect.map((labels) => labels.map((label) => ({ name: label.name, color: `#${label.color}` }))),
				)

			const addPullRequestLabel = (repository: string, number: number, label: string) =>
				ghVoid("addPullRequestLabel", ["pr", "edit", String(number), "--repo", repository, "--add-label", label])

			const removePullRequestLabel = (repository: string, number: number, label: string) =>
				ghVoid("removePullRequestLabel", ["pr", "edit", String(number), "--repo", repository, "--remove-label", label])

			return GitHubService.of({
				listPullRequestPage,
				listMergeQueueEntries,
				getPullRequestDetails,
				getAuthenticatedUser,
				getPullRequestDiff,
				listWorkflowRunsForCommit,
				getWorkflowRunDetails,
				listPullRequestReviewComments,
				listPullRequestComments,
				getPullRequestMergeInfo,
				getRepositoryMergeMethods,
				mergePullRequest,
				dequeuePullRequest,
				closePullRequest,
				createPullRequestComment,
				createPullRequestIssueComment,
				replyToReviewComment,
				editPullRequestIssueComment,
				editReviewComment,
				deletePullRequestIssueComment,
				deleteReviewComment,
				submitPullRequestReview,
				toggleDraftStatus,
				listRepoLabels,
				addPullRequestLabel,
				removePullRequestLabel,
			})
		}),
	)

	static readonly layer = GitHubService.layerNoDeps.pipe(Layer.provide(CommandRunner.layer))
}
