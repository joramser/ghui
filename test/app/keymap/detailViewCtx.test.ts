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
	test("routes pull request detail refresh and metadata actions", () => {
		const { ctx, called } = detailCtx()

		ctx.refresh()
		ctx.copyMetadata()
		ctx.openInBrowser()

		expect(called).toEqual(["pull.refresh", "pull.copy-metadata", "pull.open-browser"])
	})
})
