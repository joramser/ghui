import { describe, expect, test } from "bun:test"
import { resolveFooterHints, type HintsContext } from "../../../src/app/workspace/FooterHints.tsx"

const baseCtx = (overrides: Partial<HintsContext> = {}): HintsContext => ({
	width: 120,
	filterMode: false,
	showFilterClear: false,
	detailFullView: false,
	diffFullView: false,
	diffRangeActive: false,
	runsFullView: false,
	runsInDetail: false,
	commentsViewActive: false,
	commentsViewOnRealComment: false,
	commentsViewCanEditSelected: false,
	hasSelectedPullRequest: true,
	canDequeue: false,
	hasError: false,
	...overrides,
})

const formatHints = (ctx: HintsContext): string =>
	resolveFooterHints(ctx)
		.map((item) => `${item.key} ${item.label}`)
		.join("  ")

describe("resolveFooterHints", () => {
	test("list view omits obvious arrow/enter hints and surfaces copy, browser, editor, labels, and commands", () => {
		const rendered = formatHints(baseCtx({ width: 94 }))
		expect(rendered).toBe("/ filter  d diff  c comments  a checks  y copy  o browser  e editor  t labels  ? commands")
		expect(rendered).not.toContain("↑↓")
		expect(rendered).not.toContain("←→")
		expect(rendered).not.toContain("enter")
	})

	test("list view reveals secondary non-obvious shortcuts on wider terminals while keeping ? commands trailing", () => {
		const rendered = formatHints(baseCtx({ width: 120 }))
		expect(rendered).toBe("/ filter  d diff  c comments  a checks  y copy  o browser  e editor  t labels  r refresh  ⇧Y meta  [] group  ? commands")
	})

	test("list view keeps ? help pinned at the end even at minimum supported width (58 cols)", () => {
		const rendered = formatHints(baseCtx({ width: 58 }))
		expect(rendered).toBe("/ filter  d diff  c chat  a checks  y copy  o open  ? help")
		expect(rendered.length).toBeLessThanOrEqual(58)
	})

	test("list view prioritizes contextual clear, retry, and dequeue hints", () => {
		const rendered = formatHints(baseCtx({ width: 80, showFilterClear: true, hasError: true, canDequeue: true }))
		expect(rendered).toContain("b clear")
		expect(rendered).toContain("r retry")
		expect(rendered).toContain("x dequeue")
		expect(rendered).not.toContain("r refresh")
		expect(rendered.endsWith("? commands")).toBe(true)
	})

	test("list view dims PR-scoped hints when no pull request is selected", () => {
		const items = resolveFooterHints(baseCtx({ width: 120, hasSelectedPullRequest: false }))
		const byKey = new Map(items.map((item) => [item.key, item]))
		expect(byKey.get("/")?.disabled).toBeFalsy()
		expect(byKey.get("r")?.disabled).toBeFalsy()
		expect(byKey.get("?")?.disabled).toBeFalsy()
		for (const key of ["d", "c", "a", "y", "o", "e", "t", "⇧Y", "[]"]) {
			expect(byKey.get(key)?.disabled).toBe(true)
		}
	})

	test("detail full view exposes copy, browser, editor, labels, and metadata actions", () => {
		const rendered = formatHints(baseCtx({ width: 120, detailFullView: true }))
		expect(rendered).toBe("b back  d diff  c comments  a checks  y copy  o browser  e editor  t labels  r refresh  ⇧Y meta  ? commands")
	})

	test("diff view omits obvious line/open hints and surfaces files, range, copy, hunks, threads, split, panel, browser, editor", () => {
		const normal = formatHints(baseCtx({ width: 140, diffFullView: true }))
		expect(normal).toBe("b back  f files  v range  y copy  {} hunk  [] file  n/p thread  w wrap  ⇧V split  ⇧F panel  o browser  e editor  r reload  ? commands")

		const range = formatHints(baseCtx({ width: 120, diffFullView: true, diffRangeActive: true }))
		expect(range).toBe("enter comment  y copy  v clear  ? commands")
	})

	test("comments view omits arrow move, keeps enter reply only on real comments, and appends ? commands", () => {
		const onComment = formatHints(baseCtx({ width: 100, commentsViewActive: true, commentsViewOnRealComment: true, commentsViewCanEditSelected: true }))
		expect(onComment).toBe("b back  a new  enter reply  e edit  x delete  o browser  r refresh  ? commands")

		const empty = formatHints(baseCtx({ width: 100, commentsViewActive: true, commentsViewOnRealComment: false }))
		expect(empty).toBe("b back  a new  e edit  x delete  o browser  r refresh  ? commands")
	})

	test("runs view omits arrow/enter navigation and surfaces failure jump, browser, refresh, and commands", () => {
		const list = formatHints(baseCtx({ width: 100, runsFullView: true, runsInDetail: false }))
		expect(list).toBe("b back  o browser  r refresh  ? commands")

		const detail = formatHints(baseCtx({ width: 100, runsFullView: true, runsInDetail: true }))
		expect(detail).toBe("b back  n/p failure  o browser  r refresh  ? commands")
	})

	test("filter mode shows only apply/cancel prompt hints", () => {
		const rendered = formatHints(baseCtx({ width: 100, filterMode: true }))
		expect(rendered).toBe("enter apply filter  esc cancel")
	})

	test("never overflows the allocated width across every view and width", () => {
		const modes: Partial<HintsContext>[] = [
			{},
			{ showFilterClear: true, canDequeue: true },
			{ filterMode: true },
			{ detailFullView: true },
			{ diffFullView: true },
			{ diffFullView: true, diffRangeActive: true },
			{ commentsViewActive: true, commentsViewOnRealComment: true },
			{ runsFullView: true, runsInDetail: false },
			{ runsFullView: true, runsInDetail: true },
		]
		for (const mode of modes) {
			for (const width of [4, 6, 12, 24, 40, 58, 67, 68, 78, 94, 98, 120, 160]) {
				const rendered = formatHints(baseCtx({ ...mode, width }))
				expect(rendered.length).toBeLessThanOrEqual(width)
			}
		}
	})
})
