export interface ReleaseTarget {
	readonly id: string
	readonly bunTarget: string
}

export const releaseTargets: readonly ReleaseTarget[] = [
	{ id: "darwin-arm64", bunTarget: "bun-darwin-arm64" },
	{ id: "darwin-x64", bunTarget: "bun-darwin-x64" },
	{ id: "linux-arm64", bunTarget: "bun-linux-arm64" },
	{ id: "linux-x64", bunTarget: "bun-linux-x64" },
]

export const currentReleaseTargetId = () => {
	const os = process.platform === "darwin" ? "darwin" : process.platform === "linux" ? "linux" : null
	const arch = process.arch === "arm64" ? "arm64" : process.arch === "x64" ? "x64" : null
	return os && arch ? `${os}-${arch}` : null
}

export const findReleaseTarget = (id: string | null | undefined) => releaseTargets.find((target) => target.id === id) ?? null
