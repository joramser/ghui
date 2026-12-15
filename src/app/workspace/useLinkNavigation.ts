import type { ViewMode } from "./viewMode.js"
import type { PullRequestItem } from "../../features/pullRequests/model/domain.js"
import type { FlashNotice } from "../notice/useFlashNotice.js"
import { errorMessage } from "../../errors.js"
import { parseIssueReferenceUrl } from "../../features/pullRequests/inlineSegments.js"

export interface UseLinkNavigationInput {
	readonly pullRequests: readonly PullRequestItem[]
	readonly setViewMode: (mode: ViewMode) => void
	readonly selectPullRequestByUrl: (url: string) => void
	readonly openUrl: (url: string) => Promise<unknown>
	readonly flashNotice: FlashNotice
}

export interface LinkNavigation {
	readonly navigateIssueReference: (repository: string, number: number) => boolean
	readonly openInlineLink: (url: string) => void
}

/**
 * Resolve loaded PR references locally and open everything else (including
 * issues and unloaded PRs) in GitHub.
 */
export const useLinkNavigation = ({ pullRequests, setViewMode, selectPullRequestByUrl, openUrl, flashNotice }: UseLinkNavigationInput): LinkNavigation => {
	const navigateIssueReference = (repository: string, number: number): boolean => {
		const pullRequest = pullRequests.find((item) => item.repository === repository && item.number === number)
		if (pullRequest) {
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
			.catch((error) => flashNotice(errorMessage(error), "error"))
	}

	return { navigateIssueReference, openInlineLink }
}
