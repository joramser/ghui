import { HintRow, type HintItem } from "../../ui/primitives.js"

export interface HintsContext {
	readonly width: number
	readonly filterMode: boolean
	readonly showFilterClear: boolean
	readonly detailFullView: boolean
	readonly diffFullView: boolean
	readonly diffRangeActive: boolean
	readonly runsFullView: boolean
	readonly runsInDetail: boolean
	readonly commentsViewActive: boolean
	readonly commentsViewOnRealComment: boolean
	readonly commentsViewCanEditSelected: boolean
	readonly hasSelectedPullRequest: boolean
	readonly canDequeue?: boolean
	readonly hasError: boolean
}

interface HintPlan {
	readonly items: readonly HintItem[]
	readonly trailing?: HintItem
}

const COMPACT_WIDTH = 68

const commandsHint = (compact: boolean): HintItem => ({
	key: "?",
	label: compact ? "help" : "commands",
})

const diffViewHints = (ctx: HintsContext, compact: boolean): HintPlan => {
	if (ctx.diffRangeActive) {
		return {
			items: [
				{ key: "enter", label: "comment" },
				{ key: "y", label: "copy" },
				{ key: "v", label: "clear" },
			],
			trailing: commandsHint(compact),
		}
	}

	return {
		items: [
			{ key: "b", label: "back" },
			{ key: "f", label: "files" },
			{ key: "v", label: "range" },
			{ key: "y", label: "copy" },
			{ key: "{}", label: "hunk" },
			{ key: "[]", label: "file" },
			{ key: "n/p", label: "thread" },
			{ key: "w", label: "wrap" },
			{ key: "⇧V", label: "split" },
			{ key: "⇧F", label: "panel" },
			{ key: "o", label: compact ? "open" : "browser" },
			{ key: "e", label: "editor" },
			{ key: "r", label: "reload" },
		],
		trailing: commandsHint(compact),
	}
}

const detailFullViewHints = (ctx: HintsContext, compact: boolean): HintPlan => ({
	items: [
		{ key: "b", label: "back" },
		{ key: "r", label: "retry", when: ctx.hasError },
		{ key: "d", label: "diff", when: ctx.hasSelectedPullRequest },
		{ key: "c", label: compact ? "chat" : "comments", when: ctx.hasSelectedPullRequest },
		{ key: "a", label: "checks", when: ctx.hasSelectedPullRequest },
		{ key: "y", label: "copy", when: ctx.hasSelectedPullRequest },
		{ key: "o", label: compact ? "open" : "browser", when: ctx.hasSelectedPullRequest },
		{ key: "e", label: "editor", when: ctx.hasSelectedPullRequest },
		{ key: "t", label: "labels", when: ctx.hasSelectedPullRequest },
		{ key: "r", label: "refresh", when: !ctx.hasError },
		{ key: "⇧Y", label: "meta", when: ctx.hasSelectedPullRequest },
	],
	trailing: commandsHint(compact),
})

const commentsViewHints = (ctx: HintsContext, compact: boolean): HintPlan => ({
	items: [
		{ key: "b", label: "back" },
		{ key: "a", label: "new" },
		{ key: "enter", label: "reply", when: ctx.commentsViewOnRealComment },
		{ key: "e", label: "edit", disabled: !ctx.commentsViewCanEditSelected },
		{ key: "x", label: "delete", disabled: !ctx.commentsViewCanEditSelected },
		{ key: "o", label: compact ? "open" : "browser", disabled: !ctx.commentsViewOnRealComment },
		{ key: "r", label: "refresh" },
	],
	trailing: commandsHint(compact),
})

const runsViewHints = (ctx: HintsContext, compact: boolean): HintPlan => ({
	items: ctx.runsInDetail
		? [
				{ key: "b", label: "back" },
				{ key: "n/p", label: "failure" },
				{ key: "o", label: compact ? "open" : "browser" },
				{ key: "r", label: "refresh" },
			]
		: [
				{ key: "b", label: "back" },
				{ key: "o", label: compact ? "open" : "browser" },
				{ key: "r", label: "refresh" },
			],
	trailing: commandsHint(compact),
})

const defaultHints = (ctx: HintsContext, compact: boolean): HintPlan => {
	const disabled = !ctx.hasSelectedPullRequest

	return {
		items: [
			{ key: "/", label: "filter" },
			{ key: "b", label: "clear", when: ctx.showFilterClear },
			{ key: "r", label: "retry", when: ctx.hasError },
			{ key: "x", label: "dequeue", when: Boolean(ctx.canDequeue) },
			{ key: "d", label: "diff", disabled },
			{ key: "c", label: compact ? "chat" : "comments", disabled },
			{ key: "a", label: "checks", disabled },
			{ key: "y", label: "copy", disabled },
			{ key: "o", label: compact ? "open" : "browser", disabled },
			{ key: "e", label: "editor", disabled },
			{ key: "t", label: "labels", disabled },
			{ key: "r", label: "refresh", when: !ctx.hasError },
			{ key: "⇧Y", label: "meta", disabled },
			{ key: "[]", label: "group", disabled },
		],
		trailing: commandsHint(compact),
	}
}

const hintPlanFor = (ctx: HintsContext): HintPlan => {
	if (ctx.filterMode) {
		return {
			items: [
				{ key: "enter", label: "apply filter" },
				{ key: "esc", label: "cancel" },
			],
		}
	}
	const compact = ctx.width < COMPACT_WIDTH
	if (ctx.commentsViewActive) return commentsViewHints(ctx, compact)
	if (ctx.runsFullView) return runsViewHints(ctx, compact)
	if (ctx.diffFullView) return diffViewHints(ctx, compact)
	if (ctx.detailFullView) return detailFullViewHints(ctx, compact)
	return defaultHints(ctx, compact)
}

const hintWidth = (item: HintItem): number => item.key.length + 1 + item.label.length

export const resolveFooterHints = (ctx: HintsContext): readonly HintItem[] => {
	const plan = hintPlanFor(ctx)
	const trailing = plan.trailing && plan.trailing.when !== false && hintWidth(plan.trailing) <= ctx.width ? plan.trailing : undefined
	const budget = trailing ? ctx.width - hintWidth(trailing) - 2 : ctx.width

	const items: HintItem[] = []
	let used = 0
	for (const item of plan.items) {
		if (item.when === false) continue
		const size = hintWidth(item)
		const needed = items.length === 0 ? size : size + 2
		if (used + needed > budget) break
		used += needed
		items.push(item)
	}

	if (trailing) items.push(trailing)
	return items
}

export const FooterHints = (props: HintsContext) => <HintRow items={resolveFooterHints(props)} />
