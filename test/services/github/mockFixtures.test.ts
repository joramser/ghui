import { afterEach, expect, test } from "bun:test"
import { loadMockFixtureSnapshot } from "../../../src/services/github/mockFixtures.js"

const previousFixturePath = process.env.GHUI_MOCK_FIXTURE_PATH

afterEach(() => {
	if (previousFixturePath === undefined) delete process.env.GHUI_MOCK_FIXTURE_PATH
	else process.env.GHUI_MOCK_FIXTURE_PATH = previousFixturePath
})

test("the off fixture path disables fixture loading", () => {
	process.env.GHUI_MOCK_FIXTURE_PATH = "off"
	expect(loadMockFixtureSnapshot()).toBeNull()
})
