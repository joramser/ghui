import type { MergeQueueTarget, PullRequestItem } from "./domain.js"

const DEFAULT_MAX_AUTO_REPOS = 20

/**
 * Parse a repository target string:
 *   - `"owner/repo"` -> `{ repository: "owner/repo", branch: null }` (default branch)
 *   - `"owner/repo@release"` -> `{ repository: "owner/repo", branch: "release" }`
 */
export const parseMergeQueueRepoSpec = (raw: string): MergeQueueTarget | null => {
	const trimmed = raw.trim()
	if (trimmed.length === 0) return null
	const atIndex = trimmed.indexOf("@")
	const repoPart = (atIndex >= 0 ? trimmed.slice(0, atIndex) : trimmed).trim()
	const branchPart = atIndex >= 0 ? trimmed.slice(atIndex + 1).trim() : null
	if (atIndex >= 0 && (!branchPart || branchPart.length === 0)) return null
	const parts = repoPart.split("/")
	if (parts.length !== 2 || !parts[0] || !parts[1] || /\s/.test(repoPart)) return null
	if (branchPart && /\s/.test(branchPart)) return null
	return { repository: repoPart, branch: branchPart }
}

export const parseMergeQueueRepoSpecs = (values: readonly string[]): readonly MergeQueueTarget[] => {
	const seen = new Set<string>()
	const targets: MergeQueueTarget[] = []
	for (const value of values) {
		const parsed = parseMergeQueueRepoSpec(value)
		if (!parsed) continue
		const key = `${parsed.repository.toLowerCase()}@${parsed.branch ?? ""}`
		if (seen.has(key)) continue
		seen.add(key)
		targets.push(parsed)
	}
	return targets
}

/**
 * Build the deduplicated list of `(repository, branch)` merge-queue targets to
 * query from:
 *   1. Explicitly configured `mergeQueueRepos` (always included first).
 *   2. Active repositories seen in `MY PRs` and `ASSIGNED` (default branch,
 *      plus any non-default branch where a PR is already known to be queued),
 *      ordered by most recent PR update and capped at `maxAutoRepos`.
 */
export const extractMergeQueueTargets = (
	configured: readonly MergeQueueTarget[],
	pullRequests: readonly PullRequestItem[],
	maxAutoRepos = DEFAULT_MAX_AUTO_REPOS,
): readonly MergeQueueTarget[] => {
	const targets: MergeQueueTarget[] = []
	const seen = new Set<string>()
	const defaultBranchByRepo = new Map<string, string>()

	for (const pr of pullRequests) {
		const repoKey = pr.repository.toLowerCase()
		if (!defaultBranchByRepo.has(repoKey) && pr.defaultBranchName) {
			defaultBranchByRepo.set(repoKey, pr.defaultBranchName)
		}
	}

	const canonicalKey = (target: MergeQueueTarget) => {
		const repoKey = target.repository.toLowerCase()
		const defaultBranch = defaultBranchByRepo.get(repoKey)
		const effectiveBranch = target.branch === null || (defaultBranch && target.branch === defaultBranch) ? "" : target.branch
		return `${repoKey}@${effectiveBranch}`
	}

	const push = (target: MergeQueueTarget) => {
		const key = canonicalKey(target)
		if (seen.has(key)) return false
		seen.add(key)
		targets.push(target)
		return true
	}

	for (const target of configured) {
		push(target)
	}

	const sorted = [...pullRequests].sort((left, right) => right.updatedAt.getTime() - left.updatedAt.getTime())
	let autoRepoCount = 0
	const seenAutoRepos = new Set<string>()

	for (const pr of sorted) {
		const repoKey = pr.repository.toLowerCase()
		if (!seenAutoRepos.has(repoKey)) {
			if (autoRepoCount >= maxAutoRepos) continue
			seenAutoRepos.add(repoKey)
			autoRepoCount += 1
			push({ repository: pr.repository, branch: null })
		}
		if (pr.mergeQueue && pr.mergeQueue.branch && pr.mergeQueue.branch !== pr.defaultBranchName) {
			push({ repository: pr.repository, branch: pr.mergeQueue.branch })
		}
	}

	return targets
}
