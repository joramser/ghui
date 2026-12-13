import { TextAttributes } from "@opentui/core"
import type { LoadStatus, PullRequestItem } from "./model/domain.js"
import { calendarDaysAgo, daysOpen } from "./date.js"
import { colors } from "../../preferences/colors.js"
import { SelectableRow, useHoverState } from "../../ui/SelectableRow.js"
import { fitCell, MatchedCell, PlainLine, SectionTitle, TextLine } from "../../ui/primitives.js"
import { authoredGroups, pullRequestRowDisplay, repoColor, reviewIcon } from "./presentation.js"

export type PullRequestGroups = Array<[string, PullRequestItem[]]>

const pullRequestListRowHeight = (row: PullRequestListRow) => (row._tag === "pull-request" && !row.compact ? 2 : 1)

export type PullRequestListRow =
	| { readonly _tag: "title" }
	| { readonly _tag: "message"; readonly text: string; readonly color: string }
	| { readonly _tag: "repository"; readonly groupLabel: string; readonly repository: string }
	| { readonly _tag: "group"; readonly label: string }
	| {
			readonly _tag: "pull-request"
			readonly pullRequest: PullRequestItem
			readonly numberWidth: number
			readonly ageWidth: number
			readonly authored: boolean
			readonly compact: boolean
	  }
	| { readonly _tag: "load-more"; readonly text: string }

const GROUP_ICON = "◆"

const getRowLayout = (contentWidth: number, numberWidth: number, ageWidth: number) => {
	const reviewWidth = 1
	const feedbackWidth = 2
	const checkWidth = 2
	const fixedWidth = 2 + reviewWidth + 1 + numberWidth + 1 + feedbackWidth + ageWidth + checkWidth
	const titleWidth = Math.max(8, contentWidth - fixedWidth)
	return { reviewWidth, feedbackWidth, checkWidth, ageWidth, numberWidth, titleWidth }
}

const groupNumberWidth = (pullRequests: readonly PullRequestItem[]) => {
	if (pullRequests.length === 0) return 4
	const maxLen = Math.max(...pullRequests.map((pr) => String(pr.number).length))
	return maxLen + 1
}

const groupAgeWidth = (pullRequests: readonly PullRequestItem[], authored: boolean) => {
	if (pullRequests.length === 0) return 4
	const maxLen = Math.max(...pullRequests.map((pr) => `${authored ? calendarDaysAgo(pr.createdAt) : daysOpen(pr.updatedAt)}d`.length))
	return Math.max(4, maxLen + 1)
}

const GroupTitle = ({ label, color, filterText }: { label: string; color: string; filterText: string }) => (
	<TextLine>
		<span fg={color}>{GROUP_ICON} </span>
		<span fg={color} attributes={TextAttributes.BOLD}>
			<MatchedCell text={label} width={label.length} query={filterText} />
		</span>
	</TextLine>
)

export const buildPullRequestListRows = ({
	groups,
	status,
	error,
	filterText,
	loadedCount,
	hasMore,
	isLoadingMore,
	loadingIndicator = "-",
	showTitle = true,
	showRepositoryGroups = true,
	compact = false,
}: {
	readonly groups: PullRequestGroups
	readonly status: LoadStatus
	readonly error: string | null
	readonly filterText: string
	readonly loadedCount: number
	readonly hasMore: boolean
	readonly isLoadingMore: boolean
	readonly loadingIndicator?: string
	readonly showTitle?: boolean
	readonly showRepositoryGroups?: boolean
	readonly compact?: boolean
}): readonly PullRequestListRow[] => {
	const itemCount = groups.reduce((count, [, pullRequests]) => count + pullRequests.length, 0)
	const rows: PullRequestListRow[] = showTitle ? [{ _tag: "title" }] : []
	if (status === "loading" && itemCount === 0) rows.push({ _tag: "message", text: "- Loading pull requests...", color: colors.muted })
	if (status === "error") rows.push({ _tag: "message", text: `- ${error ?? "Could not load pull requests."}`, color: colors.error })
	if (status === "ready" && itemCount === 0)
		rows.push({ _tag: "message", text: filterText.length > 0 ? "- No matching pull requests." : "- No open pull requests.", color: colors.muted })
	for (const [label, pullRequests] of groups) {
		if (showRepositoryGroups) rows.push({ _tag: "group", label })
		const numberWidth = groupNumberWidth(pullRequests)
		const authored = authoredGroups.some((date) => date === label)
		const ageWidth = groupAgeWidth(pullRequests, authored)
		const showRepoHeadings = showRepositoryGroups && pullRequests.some((pr) => pr.repository !== pullRequests[0]?.repository)
		let previousRepo: string | undefined
		for (const pullRequest of pullRequests) {
			if (showRepoHeadings && previousRepo !== pullRequest.repository) {
				rows.push({ _tag: "repository", groupLabel: label, repository: pullRequest.repository })
				previousRepo = pullRequest.repository
			}
			rows.push({ _tag: "pull-request", pullRequest, numberWidth, ageWidth, authored, compact })
		}
	}
	if (status === "ready" && itemCount > 0 && (hasMore || isLoadingMore)) {
		rows.push({
			_tag: "load-more",
			text: isLoadingMore ? `${loadingIndicator} Loading more pull requests... (${loadedCount} loaded)` : `↓ Press enter to load more  ·  ${loadedCount} loaded`,
		})
	}
	return rows
}

export const pullRequestListRowIndex = (rows: readonly PullRequestListRow[], url: string | null, loadMoreSelected = false) => {
	if (!url && !loadMoreSelected) return null
	let line = 0
	for (const row of rows) {
		if (row._tag === "pull-request" && row.pullRequest.url === url) return line
		if (row._tag === "load-more" && loadMoreSelected) return line
		line += pullRequestListRowHeight(row)
	}
	return null
}

export const pullRequestListVisualLineCount = (rows: readonly PullRequestListRow[]) => rows.reduce((count, row) => count + pullRequestListRowHeight(row), 0)

const PullRequestRow = ({
	pullRequest,
	selected,
	hovered,
	contentWidth,
	numWidth,
	ageColWidth,
	authored,
	filterText,
	compact,
	showInlineAuthor,
	onSelect,
	onHoverChange,
}: {
	pullRequest: PullRequestItem
	selected: boolean
	hovered: boolean
	contentWidth: number
	numWidth: number
	ageColWidth: number
	authored: boolean
	filterText: string
	compact: boolean
	showInlineAuthor: boolean
	onSelect: () => void
	onHoverChange: (hovered: boolean) => void
}) => {
	const ageText = `${authored ? calendarDaysAgo(pullRequest.createdAt) : daysOpen(pullRequest.updatedAt)}d`
	const title = pullRequest.title.trim()
	const feedback = pullRequest.inbox?.feedback
	const feedbackText = feedback === "yes" ? " •" : feedback === "unknown" ? " ?" : "  "
	const feedbackFg = feedback === "yes" ? colors.accent : colors.muted
	const { reviewWidth, feedbackWidth, checkWidth, ageWidth, numberWidth, titleWidth } = getRowLayout(contentWidth, numWidth, ageColWidth)
	const rowWidth = 2 + reviewWidth + 1 + numberWidth + 1 + titleWidth + feedbackWidth + ageWidth + checkWidth
	const fillerWidth = Math.max(0, contentWidth - rowWidth)
	const metaIndentWidth = 2 + reviewWidth + 1
	const metaWidth = Math.max(8, contentWidth - metaIndentWidth)
	const branchText =
		pullRequest.headRefName === pullRequest.baseRefName
			? null
			: pullRequest.baseRefName === pullRequest.defaultBranchName
				? pullRequest.headRefName
				: `${pullRequest.headRefName} → ${pullRequest.baseRefName}`
	const display = pullRequestRowDisplay(pullRequest, selected)
	const visibleBadge = display.badge && titleWidth - (display.badge.text.length + 1) >= 10 ? display.badge : null
	const badgeSpace = visibleBadge ? visibleBadge.text.length + 1 : 0
	const bodyWidth = titleWidth - badgeSpace
	const authorText = `@${pullRequest.author}`
	const inlineAuthorWidth = showInlineAuthor ? Math.min(authorText.length, Math.max(0, Math.floor((bodyWidth - 1) / 2))) : 0
	const inlineAuthorSpace = inlineAuthorWidth > 0 ? inlineAuthorWidth + 1 : 0
	const titleTextWidth = Math.max(1, bodyWidth - inlineAuthorSpace)
	const branchWidth = branchText ? Math.max(0, metaWidth - authorText.length - 1) : 0

	return (
		<SelectableRow width={contentWidth} selected={selected} hovered={hovered} onSelect={onSelect} onHoverChange={onHoverChange}>
			{(rowBg) => (
				<>
					<TextLine width={contentWidth} fg={display.rowFg} bg={rowBg}>
						<span fg={colors.accent}>{selected ? "▸ " : "  "}</span>
						<span fg={display.indicatorFg}>{fitCell(reviewIcon(pullRequest), reviewWidth)}</span>
						<span> </span>
						<span fg={display.numberFg}>
							<MatchedCell text={`#${pullRequest.number}`} width={numberWidth} query={filterText} align="right" />
						</span>
						<span> </span>
						<span>
							<MatchedCell text={title} width={titleTextWidth} query={filterText} />
						</span>
						{inlineAuthorWidth > 0 ? (
							<span fg={colors.muted}>
								{" "}
								<MatchedCell text={authorText} width={inlineAuthorWidth} query={filterText} />
							</span>
						) : null}
						{visibleBadge ? <span fg={visibleBadge.fg}>{` ${visibleBadge.text}`}</span> : null}
						<span fg={feedbackFg}>{feedbackText}</span>
						<span fg={colors.muted}>{fitCell(ageText, ageWidth, "right")}</span>
						<span fg={display.checkFg}>{fitCell(display.checkText, checkWidth, "right")}</span>
						{fillerWidth > 0 ? <span>{" ".repeat(fillerWidth)}</span> : null}
					</TextLine>
					{compact ? null : (
						<TextLine width={contentWidth} fg={colors.muted} bg={rowBg}>
							<span>{" ".repeat(metaIndentWidth)}</span>
							<MatchedCell text={authorText} width={branchText ? authorText.length : metaWidth} query={filterText} />
							{branchText ? <span> </span> : null}
							{branchText ? (
								<span fg={colors.separator}>
									<MatchedCell text={branchText} width={branchWidth} query={filterText} />
								</span>
							) : null}
						</TextLine>
					)}
				</>
			)}
		</SelectableRow>
	)
}

export const PullRequestList = ({
	groups,
	selectedUrl,
	loadMoreSelected = false,
	status,
	error,
	contentWidth,
	filterText,
	loadedCount,
	hasMore,
	isLoadingMore,
	loadingIndicator,
	onSelectPullRequest,
	onSelectLoadMore,
	showTitle = true,
	showRepositoryGroups = true,
	compact = false,
	showInlineAuthor = false,
}: {
	groups: PullRequestGroups
	selectedUrl: string | null
	loadMoreSelected?: boolean
	status: LoadStatus
	error: string | null
	contentWidth: number
	filterText: string
	loadedCount: number
	hasMore: boolean
	isLoadingMore: boolean
	loadingIndicator: string
	onSelectPullRequest: (url: string) => void
	onSelectLoadMore?: () => void
	showTitle?: boolean
	showRepositoryGroups?: boolean
	compact?: boolean
	showInlineAuthor?: boolean
}) => {
	const rows = buildPullRequestListRows({
		groups,
		status,
		error,
		filterText,
		loadedCount,
		hasMore,
		isLoadingMore,
		loadingIndicator,
		showTitle,
		showRepositoryGroups,
		compact,
	})
	const { isHovered, onHoverChange } = useHoverState<string>()

	return (
		<box width={contentWidth} flexDirection="column">
			{rows.map((row, index) => {
				if (row._tag === "title") return <SectionTitle key="title" title="PULL REQUESTS" />
				if (row._tag === "message") return <PlainLine key={`message-${index}`} text={row.text} fg={row.color} />
				if (row._tag === "load-more")
					return (
						<SelectableRow key="load-more" width={contentWidth} selected={loadMoreSelected} hovered={false} onSelect={() => onSelectLoadMore?.()} onHoverChange={() => {}}>
							{(rowBg) => (
								<TextLine width={contentWidth} fg={colors.muted} bg={rowBg}>
									<span>{row.text}</span>
								</TextLine>
							)}
						</SelectableRow>
					)
				if (row._tag === "group") return <GroupTitle key={`group-${row.label}`} label={row.label} color={repoColor(row.label)} filterText={filterText} />

				if (row._tag === "repository")
					return (
						<TextLine key={`repo-${row.groupLabel}-${row.repository}`} width={contentWidth}>
							<span fg={colors.separator}>{"  └ "}</span>
							<span fg={repoColor(row.repository)} attributes={TextAttributes.BOLD}>
								<MatchedCell text={row.repository} width={Math.max(1, contentWidth - 4)} query={filterText} />
							</span>
						</TextLine>
					)
				const pullRequestUrl = row.pullRequest.url
				return (
					<PullRequestRow
						key={pullRequestUrl}
						pullRequest={row.pullRequest}
						selected={pullRequestUrl === selectedUrl}
						hovered={isHovered(pullRequestUrl)}
						contentWidth={contentWidth}
						numWidth={row.numberWidth}
						ageColWidth={row.ageWidth}
						authored={row.authored}
						filterText={filterText}
						compact={row.compact}
						showInlineAuthor={showInlineAuthor}
						onSelect={() => onSelectPullRequest(pullRequestUrl)}
						onHoverChange={onHoverChange(pullRequestUrl)}
					/>
				)
			})}
		</box>
	)
}
