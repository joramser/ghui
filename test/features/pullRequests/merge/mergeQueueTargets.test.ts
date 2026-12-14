import { afterEach, describe, expect, test } from "bun:test"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Effect } from "effect"
import type { PullRequestItem } from "../../../../src/features/pullRequests/model/domain.ts"
import { extractMergeQueueTargets, parseMergeQueueRepoSpec, parseMergeQueueRepoSpecs } from "../../../../src/features/pullRequests/model/mergeQueueTargets.ts"
import { loadStoredMergeQueueRepos } from "../../../../src/preferences/themeStore.ts"

const makePullRequest = (overrides: Partial<PullRequestItem> & Pick<PullRequestItem, "repository" | "number">): PullRequestItem => ({
	author: "alice",
	headRefOid: "abc",
	headRefName: "feat/demo",
	baseRefName: "main",
	defaultBranchName: "main",
	title: `PR #${overrides.number}`,
	body: "",
	labels: [],
	additions: 1,
	deletions: 0,
	changedFiles: 1,
	state: "open",
	reviewStatus: "approved",
	checkStatus: "passing",
	checkSummary: "1/1",
	checks: [],
	autoMergeEnabled: false,
	detailLoaded: true,
	createdAt: new Date("2026-08-01T10:00:00Z"),
	updatedAt: new Date("2026-08-01T12:00:00Z"),
	closedAt: null,
	url: `https://github.com/${overrides.repository}/pull/${overrides.number}`,
	...overrides,
})

describe("parseMergeQueueRepoSpec", () => {
	test("parses owner/repo and owner/repo@branch specs", () => {
		expect(parseMergeQueueRepoSpec("org/repo")).toEqual({ repository: "org/repo", branch: null })
		expect(parseMergeQueueRepoSpec("  org/repo@release/v2  ")).toEqual({ repository: "org/repo", branch: "release/v2" })
	})

	test("rejects malformed specs", () => {
		expect(parseMergeQueueRepoSpec("")).toBeNull()
		expect(parseMergeQueueRepoSpec("just-a-name")).toBeNull()
		expect(parseMergeQueueRepoSpec("org/repo@")).toBeNull()
		expect(parseMergeQueueRepoSpec("a/b/c")).toBeNull()
		expect(parseMergeQueueRepoSpec("org / repo")).toBeNull()
	})

	test("deduplicates specs case-insensitively", () => {
		expect(parseMergeQueueRepoSpecs(["Org/Repo", "org/repo", "org/repo@release", "invalid"])).toEqual([
			{ repository: "Org/Repo", branch: null },
			{ repository: "org/repo", branch: "release" },
		])
	})
})

describe("extractMergeQueueTargets", () => {
	test("combines configured targets with active PR repositories and deduplicates default branches", () => {
		const configured = parseMergeQueueRepoSpecs(["org/config-only", "org/repo-a@main"])
		const prs = [
			makePullRequest({ repository: "org/repo-a", number: 1, updatedAt: new Date("2026-08-02T10:00:00Z") }),
			makePullRequest({ repository: "org/repo-b", number: 2, updatedAt: new Date("2026-08-03T10:00:00Z") }),
			makePullRequest({
				repository: "org/repo-b",
				number: 3,
				baseRefName: "release",
				defaultBranchName: "main",
				updatedAt: new Date("2026-08-03T11:00:00Z"),
				mergeQueue: {
					id: "mqe-1",
					pullRequestId: "pr-3",
					branch: "release",
					position: 1,
					state: "queued",
					enqueuedAt: null,
					estimatedTimeToMergeSeconds: null,
					enqueuer: null,
				},
			}),
		]

		expect(extractMergeQueueTargets(configured, prs)).toEqual([
			{ repository: "org/config-only", branch: null },
			{ repository: "org/repo-a", branch: "main" },
			{ repository: "org/repo-b", branch: null },
			{ repository: "org/repo-b", branch: "release" },
		])
	})

	test("caps auto-discovered repos by most recently updated while preserving all configured targets", () => {
		const configured = parseMergeQueueRepoSpecs(["org/pinned"])
		const prs = [
			makePullRequest({ repository: "org/oldest", number: 1, updatedAt: new Date("2026-08-01T10:00:00Z") }),
			makePullRequest({ repository: "org/newest", number: 2, updatedAt: new Date("2026-08-05T10:00:00Z") }),
			makePullRequest({ repository: "org/middle", number: 3, updatedAt: new Date("2026-08-03T10:00:00Z") }),
		]

		expect(extractMergeQueueTargets(configured, prs, 2)).toEqual([
			{ repository: "org/pinned", branch: null },
			{ repository: "org/newest", branch: null },
			{ repository: "org/middle", branch: null },
		])
	})
})

describe("loadStoredMergeQueueRepos", () => {
	const previousConfigDir = process.env.GHUI_CONFIG_DIR
	const previousEnvRepos = process.env.GHUI_MERGE_QUEUE_REPOS
	const tempDirs: string[] = []

	afterEach(() => {
		if (previousConfigDir === undefined) delete process.env.GHUI_CONFIG_DIR
		else process.env.GHUI_CONFIG_DIR = previousConfigDir
		if (previousEnvRepos === undefined) delete process.env.GHUI_MERGE_QUEUE_REPOS
		else process.env.GHUI_MERGE_QUEUE_REPOS = previousEnvRepos
		for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
	})

	test("reads mergeQueueRepos from config.json and merges GHUI_MERGE_QUEUE_REPOS", async () => {
		const dir = mkdtempSync(join(tmpdir(), "ghui-mq-config-"))
		tempDirs.push(dir)
		writeFileSync(join(dir, "config.json"), JSON.stringify({ mergeQueueRepos: ["org/from-file", "org/from-env", 42] }))
		process.env.GHUI_CONFIG_DIR = dir
		process.env.GHUI_MERGE_QUEUE_REPOS = "org/from-env, org/release-repo@release"

		const targets = await Effect.runPromise(loadStoredMergeQueueRepos)
		expect(targets).toEqual([
			{ repository: "org/from-env", branch: null },
			{ repository: "org/release-repo", branch: "release" },
			{ repository: "org/from-file", branch: null },
		])
	})
})
