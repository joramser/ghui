import { existsSync, readFileSync } from "node:fs"
import { resolve } from "node:path"
import type { PullRequestComment, PullRequestItem, PullRequestReviewComment } from "../../features/pullRequests/model/domain.js"

export interface MockFixturePullRequest extends PullRequestItem {
	readonly diff: string
	readonly comments: readonly PullRequestComment[]
	readonly reviewComments: readonly PullRequestReviewComment[]
}

export interface MockFixtureSnapshot {
	readonly repository: string
	readonly generatedAt: string
	readonly pullRequests: readonly MockFixturePullRequest[]
}

const fixturePath = () => {
	const configuredPath = process.env.GHUI_MOCK_FIXTURE_PATH
	if (configuredPath === "off" || configuredPath === "0" || configuredPath === "false") return null
	return resolve(process.cwd(), configuredPath ?? ".ghui/opencode-fixtures.json")
}

const asDate = (value: unknown) => (typeof value === "string" ? new Date(value) : value instanceof Date ? value : new Date())

const reviveComment = (comment: PullRequestComment): PullRequestComment =>
	({ ...comment, createdAt: comment.createdAt === null ? null : asDate(comment.createdAt) }) as PullRequestComment

export const loadMockFixtureSnapshot = (): MockFixtureSnapshot | null => {
	const path = fixturePath()
	if (path === null || !existsSync(path)) return null
	const parsed = JSON.parse(readFileSync(path, "utf8")) as MockFixtureSnapshot
	return {
		...parsed,
		pullRequests: parsed.pullRequests.map((pullRequest) => ({
			...pullRequest,
			baseRefName: pullRequest.baseRefName ?? "main",
			defaultBranchName: pullRequest.defaultBranchName ?? pullRequest.baseRefName ?? "main",
			createdAt: asDate(pullRequest.createdAt),
			closedAt: pullRequest.closedAt === null ? null : asDate(pullRequest.closedAt),
			comments: pullRequest.comments.map(reviveComment),
			reviewComments: pullRequest.reviewComments.map((comment) => ({ ...comment, createdAt: comment.createdAt === null ? null : asDate(comment.createdAt) })),
		})),
	}
}
