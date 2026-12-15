import { TextAttributes } from "@opentui/core"
import { useState } from "react"
import { colors, mixHex, rowHoverBackground } from "../../preferences/colors.js"
import { fitCell, TextLine, trimCell } from "../../ui/primitives.js"
import { workspaceTabLabels, workspaceTabs, type WorkspaceTab } from "./tabs.js"

export type WorkspaceTabCounts = Partial<Record<WorkspaceTab, number | string>>

const tabText = (surface: WorkspaceTab, counts: WorkspaceTabCounts) => {
	const label = workspaceTabLabels[surface]
	const count = counts[surface]
	return count === undefined ? ` ${label} ` : ` ${label} ${count} `
}

export const workspaceTabSeparatorColumns = (counts: WorkspaceTabCounts, surfaces: readonly WorkspaceTab[] = workspaceTabs) => {
	const columns: number[] = []
	let column = 0
	for (const surface of surfaces) {
		column += tabText(surface, counts).length
		columns.push(column)
		column += 1
	}
	return columns
}

export const workspaceTabsWidth = (counts: WorkspaceTabCounts, surfaces: readonly WorkspaceTab[] = workspaceTabs) =>
	surfaces.reduce((sum, surface) => sum + tabText(surface, counts).length + 1, 0)

export const WorkspaceTabs = ({
	activeSurface,
	width,
	surfaces = workspaceTabs,
	counts = {},
	rightText = "",
	onSelect,
}: {
	activeSurface: WorkspaceTab
	width: number
	surfaces?: readonly WorkspaceTab[]
	counts?: WorkspaceTabCounts
	rightText?: string
	onSelect: (surface: WorkspaceTab) => void
}) => {
	const [hoveredSurface, setHoveredSurface] = useState<WorkspaceTab | null>(null)
	const activeCountColor = mixHex(colors.separator, colors.accent, 0.45)
	const rendered = surfaces.map((surface) => {
		const active = surface === activeSurface
		const label = workspaceTabLabels[surface]
		const count = counts[surface]
		const text = tabText(surface, counts)
		return { surface, active, label, count, text }
	})
	const textWidth = rendered.reduce((sum, tab) => sum + tab.text.length, 0) + rendered.length
	const maxRightWidth = Math.max(0, width - textWidth - 1)
	const statusText = rightText && maxRightWidth > 0 ? trimCell(rightText, maxRightWidth) : ""
	const filler = Math.max(0, width - textWidth - statusText.length)

	return (
		<box width={width} height={1} flexDirection="row">
			{rendered.flatMap((tab, index) => [
				...(index > 0
					? [
							<box key={`separator-${tab.surface}`} width={1} height={1}>
								<text wrapMode="none" truncate fg={colors.separator}>
									│
								</text>
							</box>,
						]
					: []),
				<box
					key={tab.surface}
					width={tab.text.length}
					height={1}
					onMouseDown={() => onSelect(tab.surface)}
					onMouseOver={() => setHoveredSurface(tab.surface)}
					onMouseOut={() => setHoveredSurface((current) => (current === tab.surface ? null : current))}
				>
					<text wrapMode="none" truncate>
						<span> </span>
						<span
							fg={tab.active ? colors.accent : colors.muted}
							attributes={tab.active ? TextAttributes.BOLD : 0}
							{...(hoveredSurface === tab.surface ? { bg: rowHoverBackground() } : {})}
						>
							{tab.label}
						</span>
						{tab.count === undefined ? null : (
							<>
								<span {...(hoveredSurface === tab.surface ? { bg: rowHoverBackground() } : {})}> </span>
								<span fg={tab.active ? activeCountColor : colors.muted} {...(hoveredSurface === tab.surface ? { bg: rowHoverBackground() } : {})}>
									{tab.count}
								</span>
							</>
						)}
						<span> </span>
					</text>
				</box>,
			])}
			<box width={1} height={1}>
				<text wrapMode="none" truncate fg={colors.separator}>
					│
				</text>
			</box>
			{filler > 0 ? <TextLine width={filler}>{fitCell("", filler)}</TextLine> : null}
			{statusText ? (
				<TextLine width={statusText.length}>
					<span fg={colors.muted}>{statusText}</span>
				</TextLine>
			) : null}
		</box>
	)
}
