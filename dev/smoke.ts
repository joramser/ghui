import { strict as assert } from "node:assert"
import { mkdtemp, rm } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { Effect } from "effect"
import { CacheService } from "../src/services/CacheService.js"
import manifest from "../package.json" with { type: "json" }
import { currentReleaseTargetId } from "./release-targets.js"

const dir = await mkdtemp(join(tmpdir(), "ghui-smoke-"))
const run = (...cmd: string[]) => {
	const result = Bun.spawnSync({ cmd, cwd: dir, stdout: "pipe", stderr: "pipe" })
	assert.equal(result.exitCode, 0, result.stderr.toString())
	return result.stdout.toString().trim()
}
const check = (executable: string) => {
	assert.equal(run(executable, "--version"), manifest.version)
	assert.match(run(executable, "--help"), /joramser\/ghui/)
}
try {
	check(join(import.meta.dir, "../bin/ghui"))
	const target = Bun.argv[2]
	if (target) {
		assert.equal(target, currentReleaseTargetId())
		const archive = join(import.meta.dir, "../dist/release", `ghui-${target}.tar.gz`)
		run("tar", "-xzf", archive, "ghui")
		check(join(dir, "ghui"))
	}
	const cached = await Effect.runPromise(
		CacheService.use((cache) => cache.readQueue("smoke", { _tag: "Queue", mode: "authored", repository: null })).pipe(
			Effect.provide(CacheService.layerSqliteFile(join(dir, "cache.sqlite"))),
		),
	)
	assert.equal(cached, null)
} finally {
	await rm(dir, { recursive: true, force: true })
}
