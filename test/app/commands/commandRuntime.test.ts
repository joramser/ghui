import { describe, expect, test } from "bun:test"
import { invokeHandoff, registerHandoff } from "../../../src/app/commands/handoffs.ts"
import { runIsolatedProbe } from "../../isolatedProbe.ts"

describe("command runtime", () => {
	test("pull.copy-url copies the pull request URL", async () => {
		const probe = `
			import { Effect } from "effect"
			import * as AtomRegistry from "effect/reactivity/AtomRegistry"
			import { dispatchCommand } from "./src/app/commands/dispatch.ts"
			import { Clipboard } from "./src/services/Clipboard.ts"
			import { noticeAtom } from "./src/app/notice/atoms.ts"
			import { selectedPullRequestAtom } from "./src/features/pullRequests/atoms.ts"
			const registry = AtomRegistry.make({ initialValues: [
				[selectedPullRequestAtom, {
					repository: "owner/repo", number: 42, title: "Fix metadata copying",
					url: "https://github.com/owner/repo/pull/42",
				}],
			] })
			const copies = []
			await Effect.runPromise(dispatchCommand("pull.copy-url").pipe(
				Effect.provideService(AtomRegistry.AtomRegistry, registry),
				Effect.provideService(Clipboard, { copy: (text) => Effect.sync(() => { copies.push(text) }) }),
			))
			console.log(JSON.stringify({ copies, notice: registry.get(noticeAtom) }))
			registry.dispose()
		`
		const stdout = await runIsolatedProbe(probe)
		expect(JSON.parse(stdout)).toEqual({
			copies: ["https://github.com/owner/repo/pull/42"],
			notice: "Pull request URL copied",
		})
	})

	test("pull.copy-metadata copies branch, review, and check metadata", async () => {
		const probe = `
			import { Effect } from "effect"
			import * as AtomRegistry from "effect/reactivity/AtomRegistry"
			import { dispatchCommand } from "./src/app/commands/dispatch.ts"
			import { Clipboard } from "./src/services/Clipboard.ts"
			import { noticeAtom } from "./src/app/notice/atoms.ts"
			import { selectedPullRequestAtom } from "./src/features/pullRequests/atoms.ts"
			const registry = AtomRegistry.make({ initialValues: [
				[selectedPullRequestAtom, {
					repository: "owner/repo", number: 42, title: "Fix metadata copying",
					url: "https://github.com/owner/repo/pull/42",
					headRefName: "fix/metadata", baseRefName: "main", reviewStatus: "approved",
					checkSummary: "checks 2/4",
					checks: [
						{ name: "lint", status: "completed", conclusion: "success" },
						{ name: "test", status: "completed", conclusion: "failure" },
						{ name: "build", status: "completed", conclusion: "timed_out" },
						{ name: "docs", status: "completed", conclusion: "skipped" },
					],
				}],
			] })
			const copies = []
			await Effect.runPromise(dispatchCommand("pull.copy-metadata").pipe(
				Effect.provideService(AtomRegistry.AtomRegistry, registry),
				Effect.provideService(Clipboard, { copy: (text) => Effect.sync(() => { copies.push(text) }) }),
			))
			console.log(JSON.stringify({ copies, notice: registry.get(noticeAtom) }))
			registry.dispose()
		`
		const stdout = await runIsolatedProbe(probe)
		expect(JSON.parse(stdout)).toEqual({
			copies: [
				[
					"Fix metadata copying",
					"owner/repo #42",
					"https://github.com/owner/repo/pull/42",
					"branch: fix/metadata -> main",
					"review: approved",
					"checks 2/4",
					"failing checks: test, build",
				].join("\n"),
			],
			notice: "Pull request metadata copied",
		})
	})

	test("handoff cleanup cannot remove a newer registration", () => {
		const calls: string[] = []
		const cleanFirst = registerHandoff("quit", () => calls.push("first"))
		const cleanSecond = registerHandoff("quit", () => calls.push("second"))

		cleanFirst()
		invokeHandoff("quit")
		cleanSecond()
		invokeHandoff("quit")

		expect(calls).toEqual(["second"])
	})
})
