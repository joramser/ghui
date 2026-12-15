import { describe, expect, test } from "bun:test"
import { buildDetailViewCtx } from "../../../src/app/keymap/contexts/detailViewCtx.ts"

const detailCtx = () => {
	const called: string[] = []
	return {
		called,
		ctx: buildDetailViewCtx({
			halfPage: 4,
			scrollDetailFullViewBy: () => {},
			scrollDetailFullViewTo: () => {},
			runCommandById: (id) => called.push(id),
		}),
	}
}

describe("buildDetailViewCtx", () => {
	test("routes pull request detail refresh and copy actions", () => {
		const { ctx, called } = detailCtx()

		ctx.refresh()
		ctx.openLabels()
		ctx.copyUrl()
		ctx.copyMetadata()
		ctx.openInBrowser()

		expect(called).toEqual(["pull.refresh", "pull.labels", "pull.copy-url", "pull.copy-metadata", "pull.open-browser"])
	})
})
