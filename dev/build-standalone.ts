import { chmod, mkdir, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { currentReleaseTargetId, findReleaseTarget, releaseTargets } from "./release-targets.js"

const root = process.cwd()
const requestedTargetId = process.argv[2]
const releaseDir = join(root, "dist", "release")

const run = (cmd: readonly string[], env?: Record<string, string | undefined>) => {
	const proc = Bun.spawnSync({ cmd: [...cmd], cwd: root, env: env ? { ...process.env, ...env } : process.env, stdout: "inherit", stderr: "inherit" })
	if (proc.exitCode !== 0) throw new Error(`Command failed (${proc.exitCode}): ${cmd.join(" ")}`)
}

const sha256 = async (path: string) => {
	const hasher = new Bun.CryptoHasher("sha256")
	hasher.update(await Bun.file(path).arrayBuffer())
	return hasher.digest("hex")
}

const selectedTargets = () => {
	if (requestedTargetId === "all") return releaseTargets

	const targetId = requestedTargetId ?? currentReleaseTargetId()
	const target = findReleaseTarget(targetId)
	if (!target) throw new Error(`Unsupported standalone target: ${targetId ?? "unknown"}`)
	return [target]
}

const targets = selectedTargets()
await rm(releaseDir, { recursive: true, force: true })
await mkdir(releaseDir, { recursive: true })

const checksums: string[] = []
const hostTargetId = currentReleaseTargetId()
const releaseVersion = process.env.GHUI_RELEASE_VERSION?.trim() || null

for (const target of targets) {
	const stageDir = join(releaseDir, target.id)
	const binaryPath = join(stageDir, "ghui")
	const assetName = `ghui-${target.id}.tar.gz`
	const assetPath = join(releaseDir, assetName)

	await mkdir(stageDir, { recursive: true })
	run([
		"bun",
		"build",
		"--compile",
		"--bytecode",
		"--format=esm",
		`--target=${target.bunTarget}`,
		...(target.id.startsWith("linux-") ? ['--define=process.env.OPENTUI_LIBC="glibc"'] : []),
		...(releaseVersion ? [`--define=__GHUI_VERSION__=${JSON.stringify(releaseVersion)}`] : []),
		`--outfile=${binaryPath}`,
		"src/standalone.ts",
	])
	await chmod(binaryPath, 0o755)

	if (target.id === hostTargetId) {
		const version = Bun.spawnSync({ cmd: [binaryPath, "--version"], cwd: root, stdout: "pipe", stderr: "pipe" })
		if (version.exitCode !== 0) throw new Error(`Standalone smoke failed for ${target.id}: ${version.stderr.toString()}`)
	}

	// Prevent BSD tar on macOS from embedding AppleDouble/xattr metadata in release archives.
	run(["tar", "-czf", assetPath, "-C", stageDir, "ghui"], { COPYFILE_DISABLE: "1" })
	const checksumLine = `${await sha256(assetPath)}  ${assetName}`
	checksums.push(checksumLine)
	await writeFile(join(releaseDir, `${assetName}.sha256`), `${checksumLine}\n`)
}

await writeFile(join(releaseDir, "checksums.txt"), `${checksums.join("\n")}\n`)
