import type { ViewMode } from "../workspace/viewMode.js"
import type { IssueItem, PullRequestItem } from "../domain.js"
import { errorMessage } from "../errors.js"
import { parseIssueReferenceUrl } from "../ui/inlineSegments.js"
import type { WorkspaceSurface } from "../workspaceSurfaces.js"

export interface UseLinkNavigationInput {
	readonly issues: readonly IssueItem[]
	readonly allIssues: readonly IssueItem[]
	readonly pullRequests: readonly PullRequestItem[]
	readonly setActiveWorkspaceSurface: (next: WorkspaceSurface) => void
	readonly setSelectedIssueIndex: (next: number) => void
	readonly setViewMode: (mode: ViewMode) => void
	readonly setFilterQuery: (next: string) => void
	readonly setFilterDraft: (next: string) => void
	readonly setFilterMode: (next: boolean) => void
	readonly selectPullRequestByUrl: (url: string) => void
	readonly openUrl: (url: string) => Promise<unknown>
	readonly flashNotice: (msg: string) => void
}

export interface LinkNavigation {
	readonly navigateIssueReference: (repository: string, number: number) => boolean
	readonly openInlineLink: (url: string) => void
}

/**
 * Navigate to issue references already available in the active queue. A
 * reference that is not loaded opens its exact GitHub URL instead of silently
 * switching to an unrelated issue list.
 */
export const useLinkNavigation = ({
	issues,
	allIssues,
	pullRequests,
	setActiveWorkspaceSurface,
	setSelectedIssueIndex,
	setViewMode,
	setFilterQuery,
	setFilterDraft,
	setFilterMode,
	selectPullRequestByUrl,
	openUrl,
	flashNotice,
}: UseLinkNavigationInput): LinkNavigation => {
	const navigateIssueReference = (repository: string, number: number): boolean => {
		const issueIndex = issues.findIndex((issue) => issue.repository === repository && issue.number === number)
		if (issueIndex >= 0) {
			setActiveWorkspaceSurface("issues")
			setSelectedIssueIndex(issueIndex)
			setViewMode("list")
			flashNotice(`Opened ${repository}#${number}`)
			return true
		}
		const unfilteredIssueIndex = allIssues.findIndex((issue) => issue.repository === repository && issue.number === number)
		if (unfilteredIssueIndex >= 0) {
			setFilterQuery("")
			setFilterDraft("")
			setFilterMode(false)
			setActiveWorkspaceSurface("issues")
			setSelectedIssueIndex(unfilteredIssueIndex)
			setViewMode("list")
			flashNotice(`Opened ${repository}#${number}`)
			return true
		}
		const pullRequest = pullRequests.find((item) => item.repository === repository && item.number === number)
		if (pullRequest) {
			setActiveWorkspaceSurface("pullRequests")
			selectPullRequestByUrl(pullRequest.url)
			setViewMode("list")
			flashNotice(`Opened ${repository}#${number}`)
			return true
		}

		return false
	}

	const openInlineLink = (url: string) => {
		const issueReference = parseIssueReferenceUrl(url)
		const targetUrl = issueReference ? `https://github.com/${issueReference.repository}/issues/${issueReference.number}` : url
		if (issueReference && navigateIssueReference(issueReference.repository, issueReference.number)) return
		void openUrl(targetUrl)
			.then(() => flashNotice(`Opened ${targetUrl}`))
			.catch((error) => flashNotice(errorMessage(error)))
	}

	return { navigateIssueReference, openInlineLink }
}
