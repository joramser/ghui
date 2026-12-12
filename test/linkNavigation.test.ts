import { expect, test } from "bun:test"
import type { PullRequestItem } from "../src/domain.ts"
import { useLinkNavigation } from "../src/hooks/useLinkNavigation.ts"
import { issueReferenceUrl } from "../src/ui/inlineSegments.ts"

test("inline references match repository and number before falling back to GitHub", () => {
	const opened: string[] = []
	const selected: string[] = []
	const pr = { repository: "owner/first", number: 42, url: "https://github.com/owner/first/pull/42" } as PullRequestItem
	const { openInlineLink } = useLinkNavigation({
		issues: [],
		allIssues: [],
		pullRequests: [pr],
		setActiveWorkspaceSurface: () => {},
		setSelectedIssueIndex: () => {},
		setViewMode: () => {},
		setFilterQuery: () => {},
		setFilterDraft: () => {},
		setFilterMode: () => {},
		flashNotice: () => {},
		selectPullRequestByUrl: (url) => selected.push(url),
		openUrl: async (url) => opened.push(url),
	})
	openInlineLink(issueReferenceUrl("owner/first", 42))
	openInlineLink(issueReferenceUrl("owner/second", 42))
	expect(selected).toEqual([pr.url])
	expect(opened).toEqual(["https://github.com/owner/second/issues/42"])
})
