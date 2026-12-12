import { useEffect } from "react"
import { devLog } from "../devLog.js"

export interface UseStartupTasksInput {
	readonly currentQueueCacheKey: string
	readonly selectedIndex: number
	readonly persistQueueSelection: boolean
	readonly pruneCache: () => Promise<unknown>
	readonly setQueueSelection: (next: (prev: Partial<Record<string, number>>) => Partial<Record<string, number>>) => void
}

const STARTUP_PRUNE_DELAY_MS = 5_000

export const useStartupTasks = ({ currentQueueCacheKey, selectedIndex, persistQueueSelection, pruneCache, setQueueSelection }: UseStartupTasksInput): void => {
	useEffect(() => {
		const timer = globalThis.setTimeout(() => {
			void pruneCache().catch((cause) => devLog("useStartupTasks:pruneCacheFailed", { cause: String(cause) }))
		}, STARTUP_PRUNE_DELAY_MS)
		return () => globalThis.clearTimeout(timer)
	}, [pruneCache])

	useEffect(() => {
		if (!persistQueueSelection) return
		setQueueSelection((current) => (current[currentQueueCacheKey] === selectedIndex ? current : { ...current, [currentQueueCacheKey]: selectedIndex }))
	}, [currentQueueCacheKey, persistQueueSelection, selectedIndex, setQueueSelection])
}
