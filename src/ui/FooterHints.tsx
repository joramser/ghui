import { Data } from "effect"
import { HintRow, type HintItem } from "./primitives.js"

export type RetryProgress = Data.TaggedEnum<{
	Idle: {}
	Retrying: { readonly attempt: number; readonly max: number }
}>

export const RetryProgress = Data.taggedEnum<RetryProgress>()
export const initialRetryProgress: RetryProgress = RetryProgress.Idle()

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
	readonly commentsViewCount: number
	readonly canOpenDetails: boolean
	readonly canOpenDiff: boolean
	readonly canOpenComments: boolean
	readonly hasError: boolean
}

const diffViewHints = (ctx: HintsContext): readonly HintItem[] => [
	{ key: "b", label: "back" },
	{ key: "↑↓", label: ctx.diffRangeActive ? "range" : "line" },
	{ key: "enter", label: ctx.diffRangeActive ? "comment" : "open" },
	{ key: "v", label: ctx.diffRangeActive ? "clear" : "range" },
	{ key: "w", label: "wrap" },
	{ key: "[]", label: "files" },
	{ key: "r", label: "reload" },
]

const detailFullViewHints = (ctx: HintsContext): readonly HintItem[] => [
	{ key: "b", label: "back" },
	{ key: "c", label: "comments", when: ctx.canOpenComments },
	{ key: "a", label: "checks", when: ctx.canOpenDiff },
	{ key: "?", label: "commands" },
	{ key: "r", label: ctx.hasError ? "retry" : "refresh" },
	{ key: "d", label: "diff", when: ctx.canOpenDiff },
]

const commentsViewHints = (ctx: HintsContext): readonly HintItem[] => [
	{ key: "b", label: "back" },
	{ key: "↑↓", label: "move", disabled: ctx.commentsViewCount <= 1 },
	{ key: "enter", label: ctx.commentsViewOnRealComment ? "reply" : "new" },
	{ key: "a", label: "new" },
	{ key: "e", label: "edit", disabled: !ctx.commentsViewCanEditSelected },
	{ key: "x", label: "delete", disabled: !ctx.commentsViewCanEditSelected },
	{ key: "o", label: "open", disabled: !ctx.commentsViewOnRealComment },
	{ key: "r", label: "refresh" },
]

const runsViewHints = (ctx: HintsContext): readonly HintItem[] =>
	ctx.runsInDetail
		? [
				{ key: "b", label: "back" },
				{ key: "↑↓", label: "steps" },
				{ key: "enter", label: "open log" },
				{ key: "n/p", label: "failure" },
				{ key: "o", label: "run" },
				{ key: "r", label: "refresh" },
			]
		: [
				{ key: "b", label: "back" },
				{ key: "↑↓", label: "runs" },
				{ key: "enter", label: "open run" },
				{ key: "o", label: "browser" },
				{ key: "r", label: "refresh" },
			]

const defaultHints = (ctx: HintsContext): readonly HintItem[] => {
	const compact = ctx.width < 68

	return [
		{ key: "/", label: "filter" },
		{ key: "b", label: "clear", when: ctx.showFilterClear },
		{ key: "r", label: "retry", when: ctx.hasError },
		{ key: "enter", label: compact ? "view" : "details", disabled: !ctx.canOpenDetails },
		{ key: "c", label: compact ? "chat" : "comments", disabled: !ctx.canOpenComments },
		{ key: "?", label: compact ? "help" : "commands" },
		{ key: "←→", label: "tabs" },
		{ key: "d", label: "diff", disabled: !ctx.canOpenDiff },
		{ key: "a", label: "checks", disabled: !ctx.canOpenDiff },
		{ key: "r", label: "refresh", when: !ctx.hasError },
		{ key: "↑↓", label: "move" },
	]
}

const footerHints = (ctx: HintsContext): readonly HintItem[] => {
	if (ctx.filterMode)
		return [
			{ key: "enter", label: "apply filter" },
			{ key: "esc", label: "cancel" },
		]
	if (ctx.commentsViewActive) return commentsViewHints(ctx)
	if (ctx.runsFullView) return runsViewHints(ctx)
	if (ctx.diffFullView) return diffViewHints(ctx)
	if (ctx.detailFullView) return detailFullViewHints(ctx)
	return defaultHints(ctx)
}

export const FooterHints = (props: HintsContext) => {
	let remaining = props.width
	const items: HintItem[] = []
	for (const item of footerHints(props)) {
		const size = item.key.length + 1 + item.label.length
		if (item.when === false || size > remaining) continue
		remaining -= size + 2
		items.push(item)
	}
	return <HintRow items={items} />
}
