import { colors } from "../../../preferences/colors.js"
import type { StatusToken } from "../presentation.js"

const fitStatusTokens = (tokens: readonly StatusToken[], maxWidth: number): readonly { readonly text: string; readonly fg: string }[] => {
	const fitted: Array<{ readonly text: string; readonly fg: string }> = []
	let used = 0
	for (const token of tokens) {
		const candidate = used + 3 + token.text.length <= maxWidth ? token.text : token.compactText && used + 3 + token.compactText.length <= maxWidth ? token.compactText : null
		if (!candidate) continue
		fitted.push({ text: candidate, fg: token.fg })
		used += 3 + candidate.length
	}
	return fitted
}

export const SubjectMetaLine = ({
	number,
	author,
	dateText,
	statusTokens = [],
	commentsText,
	contentWidth,
}: {
	readonly number: number
	readonly author: string
	readonly dateText: string
	readonly statusTokens?: readonly StatusToken[]
	readonly commentsText?: string | null
	readonly contentWidth: number
}) => {
	const leftText = `#${number} by ${author} ${dateText}`
	const reservedRight = commentsText ? commentsText.length + 2 : 0
	const availableStatusWidth = Math.max(0, contentWidth - leftText.length - reservedRight)
	const visibleStatuses = fitStatusTokens(statusTokens, availableStatusWidth)
	const statusWidth = visibleStatuses.reduce((total, token) => total + 3 + token.text.length, 0)
	const commentsGap = commentsText ? Math.max(2, contentWidth - leftText.length - statusWidth - commentsText.length) : 0
	return (
		<>
			<span fg={colors.count}>#{number}</span>
			<span fg={colors.muted}> by </span>
			<span fg={colors.count}>{author}</span>
			<span fg={colors.muted}> {dateText}</span>
			{visibleStatuses.map((token, index) => (
				<span key={`${token.text}-${index}`}>
					<span fg={colors.separator}> · </span>
					<span fg={token.fg}>{token.text}</span>
				</span>
			))}
			{commentsText ? <span fg={colors.muted}>{" ".repeat(commentsGap)}</span> : null}
			{commentsText ? <span fg={colors.muted}>{commentsText}</span> : null}
		</>
	)
}
