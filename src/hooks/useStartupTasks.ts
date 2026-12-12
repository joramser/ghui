import { useEffect } from "react"
import { devLog } from "../devLog.js"
import type { RepoRollupRow } from "../services/CacheService.js"
import type { WorkspaceSurface } from "../workspaceSurfaces.js"

interface PullRequestLoadShape {
	readonly fetchedAt?: Date | null
}

export interface UseStartupTasksInput {
	readonly username: string | null
	readonly pullRequestLoad: PullRequestLoadShape | null
	readonly currentQueueCacheKey: string
	readonly selectedIndex: number
	readonly persistQueueSelection: boolean
	readonly activeWorkspaceSurface: WorkspaceSurface
	readonly readRepoRollup: (username: string) => Promise<readonly RepoRollupRow[]>
	readonly setRepoRollup: (rows: readonly RepoRollupRow[]) => void
	readonly pruneCache: () => Promise<unknown>
	readonly setQueueSelection: (next: (prev: Partial<Record<string, number>>) => Partial<Record<string, number>>) => void
}

export const useStartupTasks = ({
	username,
	pullRequestLoad,
	currentQueueCacheKey,
	selectedIndex,
	persistQueueSelection,
	activeWorkspaceSurface,
	readRepoRollup,
	setRepoRollup,
	pruneCache,
	setQueueSelection,
}: UseStartupTasksInput): void => {
	useEffect(() => {
		void pruneCache().catch((cause) => devLog("useStartupTasks:pruneCacheFailed", { cause: String(cause) }))
	}, [pruneCache])

	useEffect(() => {
		if (!username || activeWorkspaceSurface !== "repos") return
		void readRepoRollup(username)
			.then((rows) => setRepoRollup(rows))
			.catch((cause) => devLog("useStartupTasks:readRepoRollupFailed", { username, cause: String(cause) }))
	}, [username, activeWorkspaceSurface, pullRequestLoad?.fetchedAt, readRepoRollup, setRepoRollup])

	useEffect(() => {
		if (!persistQueueSelection) return
		setQueueSelection((current) => (current[currentQueueCacheKey] === selectedIndex ? current : { ...current, [currentQueueCacheKey]: selectedIndex }))
	}, [currentQueueCacheKey, persistQueueSelection, selectedIndex, setQueueSelection])
}
