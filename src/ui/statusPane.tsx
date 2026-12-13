import { TextAttributes } from "@opentui/core"
import { colors } from "../preferences/colors.js"
import { centerCell, Filler, PlainLine, TextLine } from "./primitives.js"

export interface StatusPaneContent {
	readonly title: string
	readonly hint: string
}

export const STATUS_CARD_ROWS = 4

export const StatusCard = ({ content, width }: { content: StatusPaneContent; width: number }) => {
	const innerWidth = Math.max(1, width - 2)
	const cardWidth = Math.min(innerWidth, Math.max(28, content.title.length + 4, content.hint.length + 4))
	const offset = " ".repeat(Math.max(0, Math.floor((innerWidth - cardWidth) / 2)))
	const cardInnerWidth = Math.max(1, cardWidth - 2)
	const contentLine = (text: string, fg: string, bold = false) => (
		<TextLine>
			<span fg={colors.separator}>{offset}│</span>
			{bold ? (
				<span fg={fg} attributes={TextAttributes.BOLD}>
					{centerCell(text, cardInnerWidth)}
				</span>
			) : (
				<span fg={fg}>{centerCell(text, cardInnerWidth)}</span>
			)}
			<span fg={colors.separator}>│</span>
		</TextLine>
	)

	return (
		<box flexDirection="column" paddingLeft={1} paddingRight={1}>
			<PlainLine text={`${offset}┌${"─".repeat(cardInnerWidth)}┐`} fg={colors.separator} />
			{contentLine(content.title, colors.count, true)}
			{contentLine(content.hint, colors.muted)}
			<PlainLine text={`${offset}└${"─".repeat(cardInnerWidth)}┘`} fg={colors.separator} />
		</box>
	)
}

export const LoadingPane = ({ content, width, height }: { content: StatusPaneContent; width: number; height: number }) => {
	const topRows = Math.max(0, Math.floor((height - STATUS_CARD_ROWS) / 2))
	const bottomRows = Math.max(0, height - topRows - STATUS_CARD_ROWS)

	return (
		<box height={height} flexDirection="column">
			<Filler rows={topRows} prefix="top" />
			<StatusCard content={content} width={width} />
			<Filler rows={bottomRows} prefix="bottom" />
		</box>
	)
}
