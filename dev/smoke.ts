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
const checkBoot = async (executable: string) => {
	const proc = Bun.spawn({
		cmd: [executable],
		cwd: dir,
		env: {
			...process.env,
			COLUMNS: "100",
			LINES: "30",
			TERM: process.env.TERM || "xterm-256color",
			GHUI_MOCK_PR_COUNT: "1",
			GHUI_MOCK_REPO_COUNT: "1",
			GHUI_MOCK_FIXTURE_PATH: "off",
			GHUI_CONFIG_DIR: join(dir, "config"),
			GHUI_CACHE_PATH: "off",
		},
		stdin: "pipe",
		stdout: "pipe",
		stderr: "pipe",
	})
	let stdout = ""
	let stderr = ""
	let timedOut = false
	const stderrDone = new Response(proc.stderr).text().then((text) => {
		stderr = text
	})
	const reader = proc.stdout.getReader()
	const decoder = new TextDecoder()
	const timeout = setTimeout(() => {
		timedOut = true
		proc.kill("SIGKILL")
	}, 15_000)
	try {
		while (true) {
			const { value, done } = await reader.read()
			if (done) break
			stdout += decoder.decode(value, { stream: true })
			const plainStdout = Bun.stripANSI(stdout)
			if (plainStdout.includes("MY PRs") && plainStdout.includes("ASSIGNED")) {
				proc.kill("SIGTERM")
				break
			}
		}
	} finally {
		clearTimeout(timeout)
		await reader.cancel().catch(() => {})
		await proc.exited
		await stderrDone
	}
	const plainStdout = Bun.stripANSI(stdout)
	const stdoutTail = plainStdout.trim().slice(-500)
	assert.equal(timedOut, false, `Timed out waiting for ${executable} to render.\nstdout tail:\n${stdoutTail}\nstderr:\n${stderr}`)
	assert.match(plainStdout, /MY PRs/, `Expected ${executable} to render MY PRs.\nstdout tail:\n${stdoutTail}\nstderr:\n${stderr}`)
	assert.match(plainStdout, /ASSIGNED/, `Expected ${executable} to render ASSIGNED.\nstdout tail:\n${stdoutTail}\nstderr:\n${stderr}`)
}
const expectedReleaseVersion = process.env.GHUI_RELEASE_VERSION?.trim() || manifest.version
const check = async (executable: string, expectedVersion: string) => {
	assert.equal(run(executable, "--version"), expectedVersion)
	assert.match(run(executable, "--help"), /joramser\/ghui/)
	await checkBoot(executable)
}
try {
	await check(join(import.meta.dir, "../bin/ghui"), manifest.version)
	const target = Bun.argv[2]
	if (target) {
		assert.equal(target, currentReleaseTargetId())
		const archive = join(import.meta.dir, "../dist/release", `ghui-${target}.tar.gz`)
		run("tar", "-xzf", archive, "ghui")
		await check(join(dir, "ghui"), expectedReleaseVersion)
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
