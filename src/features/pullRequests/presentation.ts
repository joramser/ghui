import { calendarDaysAgo } from "./date.js"
import type { CheckConclusion, MergeQueueEntryState, PullRequestItem, PullRequestLabel, ReviewStatus } from "./model/domain.js"
import { colors } from "../../preferences/colors.js"

export const shortRepoName = (repository: string) => repository.split("/")[1] ?? repository

export const repoColor = (repository: string) => colors.repos[shortRepoName(repository) as keyof typeof colors.repos] ?? colors.repos.default

const REVIEW_LABEL: Partial<Record<ReviewStatus, string>> = {
	draft: "draft",
	approved: "approved",
	changes: "changes",
	review: "review",
}

export const reviewLabel = (pullRequest: PullRequestItem) => REVIEW_LABEL[pullRequest.reviewStatus] ?? null

const passingCheckConclusions = new Set<CheckConclusion>(["success", "neutral", "skipped"])

export const failingCheckNames = (pullRequest: PullRequestItem) =>
	pullRequest.checks.flatMap((check) => (check.conclusion && !passingCheckConclusions.has(check.conclusion) ? [check.name] : []))

export const pullRequestMetadataText = (pullRequest: PullRequestItem) => {
	const lines = [pullRequest.title, `${pullRequest.repository} #${pullRequest.number}`, pullRequest.url]
	if (pullRequest.headRefName) lines.push(`branch: ${pullRequest.headRefName}${pullRequest.baseRefName ? ` -> ${pullRequest.baseRefName}` : ""}`)
	const review = reviewLabel(pullRequest)
	if (review) lines.push(`review: ${review}`)
	if (pullRequest.checkSummary) lines.push(pullRequest.checkSummary)
	const failed = failingCheckNames(pullRequest)
	if (failed.length > 0) lines.push(`failing checks: ${failed.join(", ")}`)
	return lines.join("\n")
}

export const statusColor = (status: PullRequestItem["reviewStatus"] | PullRequestItem["checkStatus"]) => colors.status[status]

const REVIEW_ICON: Record<ReviewStatus, string> = {
	draft: "○",
	approved: "✓",
	changes: "!",
	review: "●",
	none: "●",
}

const CHECK_ICON: Record<PullRequestItem["checkStatus"], string> = {
	passing: "✓",
	failing: "×",
	pending: "◐",
	none: "−",
}

// Distinct icon while detail hydration is still in flight. We use a dot for
// "checks unknown" and a dash for "no checks configured" so the column never
// looks like layout breakage — every state has a glyph.
const CHECK_UNHYDRATED_ICON = "·"

export const reviewIcon = (pullRequest: PullRequestItem) => {
	if (pullRequest.state === "merged") return "✓"
	if (pullRequest.state === "closed") return "×"
	return REVIEW_ICON[pullRequest.reviewStatus]
}

export interface StatusToken {
	readonly text: string
	readonly compactText?: string
	readonly fg: string
}

const MERGE_QUEUE_STATE_LABEL: Record<MergeQueueEntryState, string> = {
	queued: "queued",
	awaiting_checks: "awaiting checks",
	mergeable: "ready to merge",
	unmergeable: "unmergeable",
	locked: "locked",
}

const MERGE_QUEUE_STATE_SHORT_LABEL: Record<MergeQueueEntryState, string> = {
	queued: "queued",
	awaiting_checks: "checking",
	mergeable: "ready",
	unmergeable: "blocked",
	locked: "locked",
}

const MERGE_QUEUE_STATE_ICON: Record<MergeQueueEntryState, string> = {
	queued: "○",
	awaiting_checks: "◐",
	mergeable: "✓",
	unmergeable: "×",
	locked: "◆",
}

export const mergeQueueStateLabel = (state: MergeQueueEntryState) => MERGE_QUEUE_STATE_LABEL[state]
export const mergeQueueStateShortLabel = (state: MergeQueueEntryState) => MERGE_QUEUE_STATE_SHORT_LABEL[state]
export const mergeQueueStateIcon = (state: MergeQueueEntryState) => MERGE_QUEUE_STATE_ICON[state]
export const mergeQueueStateColor = (state: MergeQueueEntryState) => {
	switch (state) {
		case "mergeable":
			return colors.status.passing
		case "awaiting_checks":
			return colors.status.pending
		case "unmergeable":
			return colors.status.failing
		case "locked":
			return colors.status.review
		case "queued":
			return colors.muted
	}
}

export const pullRequestStatusTokens = (pullRequest: PullRequestItem): readonly StatusToken[] => {
	if (pullRequest.state === "merged") return [{ text: "merged", fg: colors.status.passing }]
	if (pullRequest.state === "closed") return [{ text: "closed", fg: colors.muted }]
	const tokens: StatusToken[] = []
	const review = reviewLabel(pullRequest)
	if (review) tokens.push({ text: review, fg: statusColor(pullRequest.reviewStatus) })
	if (pullRequest.mergeQueue) {
		tokens.push({
			text: `queue #${pullRequest.mergeQueue.position}`,
			compactText: `q#${pullRequest.mergeQueue.position}`,
			fg: mergeQueueStateColor(pullRequest.mergeQueue.state),
		})
	} else if (pullRequest.autoMergeEnabled) {
		tokens.push({ text: "auto-merge", compactText: "auto", fg: colors.accent })
	}
	return tokens
}

export interface PullRequestRowDisplay {
	readonly indicatorFg: string
	readonly rowFg: string
	readonly numberFg: string
	readonly checkFg: string
	readonly checkText: string
	readonly badge: { readonly text: string; readonly fg: string } | null
}

export const pullRequestRowDisplay = (pullRequest: PullRequestItem, selected: boolean, mergeQueueMode = false): PullRequestRowDisplay => {
	const isMerged = pullRequest.state === "merged"
	const isClosed = pullRequest.state === "closed"
	const isFinal = isMerged || isClosed
	const isDraft = !isFinal && pullRequest.reviewStatus === "draft"
	const queue = !isFinal ? pullRequest.mergeQueue : undefined
	const indicatorFg = isMerged
		? colors.status.passing
		: isClosed
			? colors.muted
			: mergeQueueMode && queue
				? mergeQueueStateColor(queue.state)
				: statusColor(pullRequest.reviewStatus)
	// Open PR whose detail (and therefore check rollup) hasn't arrived yet
	// gets a distinct placeholder so "checks unknown" doesn't look identical
	// to "no checks configured."
	const isUnhydrated = !isFinal && !pullRequest.detailLoaded
	const checkFg = isMerged ? colors.status.passing : isClosed ? colors.muted : isUnhydrated ? colors.muted : statusColor(pullRequest.checkStatus)
	const checkText = isUnhydrated ? CHECK_UNHYDRATED_ICON : CHECK_ICON[pullRequest.checkStatus]
	const badge =
		mergeQueueMode && queue
			? { text: mergeQueueStateShortLabel(queue.state), fg: mergeQueueStateColor(queue.state) }
			: queue && !isDraft
				? { text: `q#${queue.position}`, fg: mergeQueueStateColor(queue.state) }
				: !isFinal && !isDraft && pullRequest.autoMergeEnabled
					? { text: "auto", fg: colors.accent }
					: null
	return {
		indicatorFg,
		rowFg: selected ? colors.selectedText : isFinal ? colors.muted : colors.text,
		numberFg: isFinal || isDraft ? colors.muted : selected ? colors.accent : colors.count,
		checkFg,
		checkText,
		badge,
	}
}

const fallbackLabelColor = (name: string) => {
	let hash = 0
	for (const char of name) {
		hash = (hash * 31 + char.charCodeAt(0)) >>> 0
	}
	const hue = hash % 360
	return `hsl(${hue} 55% 35%)`
}

export const labelColor = (label: PullRequestLabel) => {
	const color = label.color?.trim()
	if (!color) return fallbackLabelColor(label.name)
	if (/^[0-9a-fA-F]{6}$/.test(color)) return `#${color}`
	return color
}

export const labelTextColor = (color: string) => {
	if (color.startsWith("#") && color.length === 7) {
		const red = Number.parseInt(color.slice(1, 3), 16)
		const green = Number.parseInt(color.slice(3, 5), 16)
		const blue = Number.parseInt(color.slice(5, 7), 16)
		const luminance = (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255
		return luminance > 0.6 ? "#111111" : "#f8fafc"
	}
	return "#f8fafc"
}

const collectGroups = <T>(items: readonly T[], getKey: (item: T) => string) => {
	const groups = new Map<string, T[]>()
	for (const item of items) {
		const key = getKey(item)
		const existing = groups.get(key)
		if (existing) {
			existing.push(item)
		} else {
			groups.set(key, [item])
		}
	}

	return groups
}

export const groupBy = <T>(items: readonly T[], getKey: (item: T) => string, orderedKeys: readonly string[] = []) => {
	const groups = collectGroups(items, getKey)
	const order = new Map(orderedKeys.map((key, index) => [key, index]))
	return [...groups.entries()].sort((left, right) => {
		const leftIndex = order.get(left[0])
		const rightIndex = order.get(right[0])
		if (leftIndex !== undefined && rightIndex !== undefined) return leftIndex - rightIndex
		if (leftIndex !== undefined) return -1
		if (rightIndex !== undefined) return 1
		return left[0].localeCompare(right[0])
	})
}

// Keep the highest ranked repository first, including during fuzzy searches.
const byRepositoryWithinGroup = ([label, prs]: [string, PullRequestItem[]]): [string, PullRequestItem[]] => {
	const repos = collectGroups(prs, (pr) => pr.repository)
	return [label, [...repos.values()].flat()]
}

export const authoredGroups = ["Today", "Yesterday", "This week", "More than 7 days"] as const

export const groupAuthored = (items: readonly PullRequestItem[], now = new Date()) => {
	const labels = authoredGroups
	return groupBy(
		items,
		(pr) => {
			const days = calendarDaysAgo(pr.createdAt, now)
			return days === 0 ? labels[0] : days === 1 ? labels[1] : days <= 7 ? labels[2] : labels[3]
		},
		labels,
	).map(byRepositoryWithinGroup)
}

export const groupAssignments = (items: readonly PullRequestItem[]) =>
	groupBy(items, (pr) => (pr.inbox?.direct === false ? "Team requests" : "Direct"), ["Direct", "Team requests"]).map(byRepositoryWithinGroup)

export const groupMergeQueue = (items: readonly PullRequestItem[]): Array<[string, PullRequestItem[]]> => {
	const groups = collectGroups(items, (pr) => {
		const branch = pr.mergeQueue?.branch ?? pr.baseRefName
		return branch && branch !== pr.defaultBranchName ? `${pr.repository} → ${branch}` : pr.repository
	})
	return [...groups.entries()].map(([label, prs]) => [
		label,
		[...prs].sort((left, right) => (left.mergeQueue?.position ?? Number.MAX_SAFE_INTEGER) - (right.mergeQueue?.position ?? Number.MAX_SAFE_INTEGER)),
	])
}
