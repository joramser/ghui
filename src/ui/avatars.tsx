import { mkdir, stat } from "node:fs/promises"
import { join } from "node:path"
import { useAtomValue } from "@effect/atom-react"
import {
	CliRenderEvents,
	NativeImage,
	resolveImageRenderProtocol,
	type CliRenderer,
	type ImageRenderProtocol,
	type ResourceContext,
	type TerminalCapabilities,
} from "@opentui/core"
import { useRenderer } from "@opentui/react"
import { useEffect, useState } from "react"
import { config } from "../services/config.js"
import type { AvatarMode } from "../preferences/avatarMode.js"
import { avatarModeAtom } from "../preferences/themeAtoms.js"

export interface AvatarSupport {
	readonly enabled: boolean
	readonly protocol: Exclude<ImageRenderProtocol, "auto">
}

const AVATAR_PIXEL_SIZE = 48
const IDENTICON_GRID = 5
const IDENTICON_PADDING = 4
const IDENTICON_CELL_SIZE = (AVATAR_PIXEL_SIZE - IDENTICON_PADDING * 2) / IDENTICON_GRID
const IDENTICON_CORNER_RADIUS = 10
const AVATAR_DISK_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000

const hashLogin = (login: string): number => {
	let hash = 0x811c9dc5
	for (let index = 0; index < login.length; index++) {
		hash ^= login.charCodeAt(index)
		hash = Math.imul(hash, 0x01000193)
	}
	return hash >>> 0
}

const hslToRgb = (hue: number, saturation: number, lightness: number): readonly [number, number, number] => {
	const s = saturation / 100
	const l = lightness / 100
	const chroma = (1 - Math.abs(2 * l - 1)) * s
	const segment = hue / 60
	const second = chroma * (1 - Math.abs((segment % 2) - 1))
	let r = 0
	let g = 0
	let b = 0
	if (segment >= 0 && segment < 1) [r, g, b] = [chroma, second, 0]
	else if (segment < 2) [r, g, b] = [second, chroma, 0]
	else if (segment < 3) [r, g, b] = [0, chroma, second]
	else if (segment < 4) [r, g, b] = [0, second, chroma]
	else if (segment < 5) [r, g, b] = [second, 0, chroma]
	else [r, g, b] = [chroma, 0, second]
	const match = l - chroma / 2
	return [Math.round((r + match) * 255), Math.round((g + match) * 255), Math.round((b + match) * 255)]
}

const roundedRectAlpha = (x: number, y: number, size: number, radius: number): number => {
	const cx = x + 0.5
	const cy = y + 0.5
	const innerMin = radius
	const innerMax = size - radius
	const dx = cx < innerMin ? innerMin - cx : cx > innerMax ? cx - innerMax : 0
	const dy = cy < innerMin ? innerMin - cy : cy > innerMax ? cy - innerMax : 0
	if (dx === 0 && dy === 0) return 255
	const dist = Math.hypot(dx, dy)
	const coverage = Math.max(0, Math.min(1, radius + 0.5 - dist))
	return Math.round(coverage * 255)
}

/**
 * Generate a deterministic 48x48 RGBA GitHub-style 5x5 symmetric identicon
 * with a soft rounded-square alpha mask for crisp terminal rendering.
 */
export const createIdenticonPixels = (login: string, size = AVATAR_PIXEL_SIZE): Uint8Array => {
	const normalized = login.trim().toLowerCase() || "unknown"
	const hash = hashLogin(normalized)
	const hue = hash % 360
	const fg = hslToRgb(hue, 72, 66)
	const bg = hslToRgb(hue, 28, 22)

	const cellSize = (size - IDENTICON_PADDING * 2) / IDENTICON_GRID
	const pixels = new Uint8Array(size * size * 4)

	const isCellFilled = (col: number, row: number): boolean => {
		const mirroredCol = col <= 2 ? col : 4 - col
		const bitIndex = row * 3 + mirroredCol
		const bitMask = 1 << bitIndex
		const mixed = hash ^ Math.imul(hash >>> 16, 0x45d9f3b)
		return (mixed & bitMask) !== 0
	}

	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) {
			const alpha = roundedRectAlpha(x, y, size, IDENTICON_CORNER_RADIUS * (size / AVATAR_PIXEL_SIZE))
			const offset = (y * size + x) * 4
			if (alpha === 0) continue

			const gx = Math.floor((x - IDENTICON_PADDING) / cellSize)
			const gy = Math.floor((y - IDENTICON_PADDING) / cellSize)
			const insideGrid = gx >= 0 && gx < IDENTICON_GRID && gy >= 0 && gy < IDENTICON_GRID
			const color = insideGrid && isCellFilled(gx, gy) ? fg : bg

			pixels[offset] = color[0]
			pixels[offset + 1] = color[1]
			pixels[offset + 2] = color[2]
			pixels[offset + 3] = alpha
		}
	}

	return pixels
}

export const resolveAvatarSupport = ({
	capabilities,
	hasResolution,
	configuredMode = "auto",
	envOverride = process.env.GHUI_AVATARS,
}: {
	readonly capabilities: TerminalCapabilities | null
	readonly hasResolution: boolean
	readonly configuredMode?: AvatarMode
	readonly envOverride?: string | undefined
}): AvatarSupport => {
	const mode = (envOverride?.trim() || configuredMode).toLowerCase()
	if (mode === "off" || mode === "0" || mode === "false") {
		return { enabled: false, protocol: "blocks" }
	}
	if (mode === "blocks" || mode === "kitty" || mode === "sixel") {
		return { enabled: true, protocol: resolveImageRenderProtocol(mode, capabilities, hasResolution) }
	}
	const protocol = resolveImageRenderProtocol("auto", capabilities, hasResolution)
	if (mode === "on" || mode === "1" || mode === "true" || mode === "force") {
		return { enabled: true, protocol }
	}
	return { enabled: protocol !== "blocks", protocol }
}

const hasPixelResolution = (renderer: CliRenderer): boolean => {
	const resolution = renderer.resolution
	const terminalWidth = renderer.terminalWidth ?? 0
	const terminalHeight = renderer.terminalHeight ?? 0
	return Boolean(resolution && resolution.width > 0 && resolution.height > 0 && terminalWidth > 0 && terminalHeight > 0)
}

export const useAvatarSupport = (): AvatarSupport => {
	const renderer = useRenderer()
	const configuredMode = useAtomValue(avatarModeAtom)
	const [support, setSupport] = useState<AvatarSupport>(() =>
		resolveAvatarSupport({
			capabilities: renderer.capabilities,
			hasResolution: hasPixelResolution(renderer),
			configuredMode,
		}),
	)

	useEffect(() => {
		const update = () => {
			const next = resolveAvatarSupport({
				capabilities: renderer.capabilities,
				hasResolution: hasPixelResolution(renderer),
				configuredMode,
			})
			setSupport((current) => (current.enabled === next.enabled && current.protocol === next.protocol ? current : next))
		}
		update()
		renderer.on(CliRenderEvents.CAPABILITIES, update)
		renderer.on("resize", update)
		return () => {
			renderer.off(CliRenderEvents.CAPABILITIES, update)
			renderer.off("resize", update)
		}
	}, [renderer, configuredMode])

	return support
}

interface CachedAvatarEntry {
	image: NativeImage
	remoteAttempted: boolean
	readonly listeners: Set<() => void>
}

const contextCaches = new WeakMap<ResourceContext, Map<string, CachedAvatarEntry>>()

const getCacheForContext = (context: ResourceContext): Map<string, CachedAvatarEntry> => {
	let cache = contextCaches.get(context)
	if (!cache) {
		cache = new Map()
		contextCaches.set(context, cache)
	}
	return cache
}

export const resolveRemoteAvatarUrl = (login: string, avatarUrl?: string | null): string | null => {
	if (process.env.GHUI_AVATAR_SOURCE?.trim().toLowerCase() === "identicon") return null
	if (process.env.GHUI_MOCK_PR_COUNT) return null
	const explicit = avatarUrl?.trim()
	if (explicit) return explicit
	const normalized = login.trim().toLowerCase()
	if (!normalized || normalized === "you" || normalized === "unknown" || normalized.endsWith("[bot]")) return null
	return `https://github.com/${encodeURIComponent(login)}.png?size=64`
}

export const avatarCacheFilePath = (cacheDir: string, url: string): string => {
	const digest = new Bun.CryptoHasher("sha256").update(url).digest("hex").slice(0, 24)
	return join(cacheDir, `${digest}.img`)
}

export type AvatarFetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>

export const loadOrFetchAvatarBytes = async ({
	url,
	cacheDir,
	fetchImpl = globalThis.fetch,
	ttlMs = AVATAR_DISK_CACHE_TTL_MS,
}: {
	readonly url: string
	readonly cacheDir: string | null
	readonly fetchImpl?: AvatarFetch
	readonly ttlMs?: number
}): Promise<Uint8Array | null> => {
	const diskPath = cacheDir ? avatarCacheFilePath(cacheDir, url) : null
	let staleBytes: Uint8Array | null = null

	if (diskPath) {
		try {
			const file = Bun.file(diskPath)
			if (await file.exists()) {
				const info = await stat(diskPath)
				const bytes = new Uint8Array(await file.arrayBuffer())
				if (bytes.byteLength > 0) {
					if (Date.now() - info.mtimeMs < ttlMs) return bytes
					staleBytes = bytes
				}
			}
		} catch {
			// Fall through to network fetch.
		}
	}

	try {
		const response = await fetchImpl(url)
		if (!response.ok) return staleBytes
		const bytes = new Uint8Array(await response.arrayBuffer())
		if (bytes.byteLength === 0) return staleBytes
		if (cacheDir && diskPath) {
			void mkdir(cacheDir, { recursive: true })
				.then(() => Bun.write(diskPath, bytes))
				.catch(() => {})
		}
		return bytes
	} catch {
		return staleBytes
	}
}

const getOrCreateAvatarEntry = (context: ResourceContext, cacheKey: string, login: string): CachedAvatarEntry => {
	const cache = getCacheForContext(context)
	const existing = cache.get(cacheKey)
	if (existing) return existing

	const identicon = NativeImage.fromRgba(createIdenticonPixels(login), AVATAR_PIXEL_SIZE, AVATAR_PIXEL_SIZE, AVATAR_PIXEL_SIZE * 4, {
		owner: context,
	})
	const entry: CachedAvatarEntry = {
		image: identicon,
		remoteAttempted: false,
		listeners: new Set(),
	}
	cache.set(cacheKey, entry)
	return entry
}

const ensureRemoteAvatar = (context: ResourceContext, remoteUrl: string | null, entry: CachedAvatarEntry) => {
	if (entry.remoteAttempted || !remoteUrl) return
	entry.remoteAttempted = true
	void loadOrFetchAvatarBytes({ url: remoteUrl, cacheDir: config.avatarCacheDir })
		.then((bytes) => {
			if (!bytes) return
			const remoteImage = NativeImage.decode(bytes, { owner: context })
			const previous = entry.image
			entry.image = remoteImage
			for (const listener of entry.listeners) listener()
			previous.dispose()
		})
		.catch(() => {})
}

export const useAvatarImage = (login: string, avatarUrl: string | undefined, enabled: boolean): NativeImage | null => {
	const renderer = useRenderer()
	const context = renderer.nativeScene?.resourceContext
	const [, setVersion] = useState(0)

	const remoteUrl = enabled ? resolveRemoteAvatarUrl(login, avatarUrl) : null
	const cacheKey = `${login}::${remoteUrl ?? "identicon"}`
	const entry = enabled && context ? getOrCreateAvatarEntry(context, cacheKey, login) : null

	useEffect(() => {
		if (!entry || !context) return
		const notify = () => setVersion((current) => current + 1)
		entry.listeners.add(notify)
		ensureRemoteAvatar(context, remoteUrl, entry)
		return () => {
			entry.listeners.delete(notify)
		}
	}, [entry, context, remoteUrl])

	return entry?.image ?? null
}

export const AvatarImage = ({
	login,
	avatarUrl,
	width,
	height,
	protocol,
}: {
	readonly login: string
	readonly avatarUrl?: string | undefined
	readonly width: number
	readonly height: number
	readonly protocol: Exclude<ImageRenderProtocol, "auto">
}) => {
	const image = useAvatarImage(login, avatarUrl, true)
	if (!image) return <box width={width} height={height} />
	return <image source={image} width={width} height={height} fit="fit" protocol={protocol} />
}

export { IDENTICON_CELL_SIZE }
