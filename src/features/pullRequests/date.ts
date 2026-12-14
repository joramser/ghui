const DAY_MS = 24 * 60 * 60 * 1000

const localDay = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS
export const calendarDaysAgo = (date: Date, now = new Date()) => Math.max(0, localDay(now) - localDay(date))

export const formatShortDate = (date: Date) => date.toLocaleDateString("en-US", { weekday: "short", month: "numeric", day: "numeric" })

export const formatTimestamp = (date: Date) => date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).toLowerCase()

export const daysOpen = (date: Date) => Math.max(0, Math.floor((Date.now() - date.getTime()) / DAY_MS))

export const formatRelativeDate = (date: Date): string => {
	const days = daysOpen(date)
	if (days === 0) return "today"
	if (days === 1) return "yesterday"
	if (days < 7) return `${days} days ago`
	if (days < 14) return "last week"
	if (days < 30) return `${Math.floor(days / 7)} weeks ago`
	if (days < 60) return "last month"
	return `${Math.floor(days / 30)} months ago`
}

const MINUTE_MS = 60 * 1000
const HOUR_MS = 60 * MINUTE_MS

export const formatQueueAge = (date: Date, now = new Date()): string => {
	const elapsedMs = Math.max(0, now.getTime() - date.getTime())
	if (elapsedMs < MINUTE_MS) return "<1m"
	if (elapsedMs < HOUR_MS) return `${Math.floor(elapsedMs / MINUTE_MS)}m`
	if (elapsedMs < DAY_MS) return `${Math.floor(elapsedMs / HOUR_MS)}h`
	return `${Math.floor(elapsedMs / DAY_MS)}d`
}

export const formatDurationSeconds = (seconds: number): string => {
	const safe = Math.max(0, Math.round(seconds))
	if (safe < 60) return "<1m"
	const totalMinutes = Math.round(safe / 60)
	if (totalMinutes < 60) return `${totalMinutes}m`
	const hours = Math.floor(totalMinutes / 60)
	const minutes = totalMinutes % 60
	return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`
}
