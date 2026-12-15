import { chmod, mkdir, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { currentReleaseTargetId, findReleaseTarget, releaseTargets, type ReleaseTarget } from "./release-targets.js"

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

const verifyBinary = async (binaryPath: string, target: ReleaseTarget) => {
	const bytes = Buffer.from(await Bun.file(binaryPath).arrayBuffer())
	if (bytes.length < 64) throw new Error(`Compiled binary for ${target.id} is unexpectedly small (${bytes.length} bytes)`)

	if (target.os === "darwin") {
		const magic = bytes.readUInt32LE(0)
		const cputype = bytes.readUInt32LE(4)
		const expectedCpu = target.cpu === "arm64" ? 0x0100000c : 0x01000007
		if (magic !== 0xfeedfacf || cputype !== expectedCpu) {
			throw new Error(`Unexpected Mach-O header for ${target.id}: magic=0x${magic.toString(16)} cputype=0x${cputype.toString(16)}`)
		}
		const ncmds = bytes.readUInt32LE(16)
		let offset = 32
		let hasCodeSignature = false
		for (let i = 0; i < ncmds && offset + 8 <= bytes.length; i++) {
			const cmd = bytes.readUInt32LE(offset)
			const cmdsize = bytes.readUInt32LE(offset + 4)
			if (cmdsize < 8 || offset + cmdsize > bytes.length) break
			if (cmd === 0x1d && cmdsize >= 16) {
				const dataoff = bytes.readUInt32LE(offset + 8)
				const datasize = bytes.readUInt32LE(offset + 12)
				hasCodeSignature = datasize > 0 && dataoff + datasize <= bytes.length
				break
			}
			offset += cmdsize
		}
		if (!hasCodeSignature) throw new Error(`Compiled Mach-O binary for ${target.id} is missing a valid LC_CODE_SIGNATURE`)
	} else {
		const isElf64 = bytes[0] === 0x7f && bytes[1] === 0x45 && bytes[2] === 0x4c && bytes[3] === 0x46 && bytes[4] === 2
		const machine = bytes.readUInt16LE(18)
		const expectedMachine = target.cpu === "arm64" ? 0xb7 : 0x3e
		if (!isElf64 || machine !== expectedMachine) {
			throw new Error(`Unexpected ELF header for ${target.id}: elf64=${isElf64} machine=0x${machine.toString(16)}`)
		}
	}

	const nativeExt = target.os === "darwin" ? ".dylib" : ".so"
	const marker = "/$bunfs/root/libopentui-"
	let foundNativeLib = false
	for (let pos = bytes.indexOf(marker); pos !== -1; pos = bytes.indexOf(marker, pos + 1)) {
		if (bytes.subarray(pos, Math.min(bytes.length, pos + 64)).includes(nativeExt)) {
			foundNativeLib = true
			break
		}
	}
	if (!foundNativeLib) {
		throw new Error(
			`Compiled binary for ${target.id} is missing embedded OpenTUI ${nativeExt} library (ensure dependencies were installed for --os=${target.os} --cpu=${target.cpu})`,
		)
	}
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
	await verifyBinary(binaryPath, target)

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
