import type { PullRequestReviewComment } from "../model/domain.js"
import { colors } from "../../../preferences/colors.js"
import { commentDisplayRows, type CommentDisplayLine, CommentSegmentsLine } from "./commentDisplay.js"
import { fitCell, HintRow, PlainLine, standardModalDims, StandardModal } from "../../../ui/primitives.js"
import type { CommentThreadModalState } from "../../../app/modals/types.js"

const commentThreadRows = (comments: readonly PullRequestReviewComment[], width: number): readonly CommentDisplayLine[] =>
	comments.flatMap((comment) => commentDisplayRows({ item: comment, width }))

export const CommentThreadModal = ({
	state,
	anchorLabel,
	comments,
	modalWidth,
	modalHeight,
	offsetLeft,
	offsetTop,
}: {
	state: CommentThreadModalState
	anchorLabel: string
	comments: readonly PullRequestReviewComment[]
	modalWidth: number
	modalHeight: number
	offsetLeft: number
	offsetTop: number
}) => {
	const { contentWidth, bodyHeight } = standardModalDims(modalWidth, modalHeight)
	const title = "Thread"
	const countText = comments.length === 1 ? "1 comment" : `${comments.length} comments`
	const rows = commentThreadRows(comments, contentWidth)
	const maxScroll = Math.max(0, rows.length - bodyHeight)
	const scrollOffset = Math.max(0, Math.min(state.scrollOffset, maxScroll))
	const visibleRows = rows.slice(scrollOffset, scrollOffset + bodyHeight)

	return (
		<StandardModal
			left={offsetLeft}
			top={offsetTop}
			width={modalWidth}
			height={modalHeight}
			title={title}
			headerRight={{ text: countText }}
			subtitle={<PlainLine text={fitCell(anchorLabel, contentWidth)} fg={colors.muted} />}
			bodyPadding={1}
			footer={
				<HintRow
					items={[
						{ key: "↑↓", label: "scroll" },
						{ key: "enter", label: "comment" },
						{ key: "b", label: "close" },
					]}
				/>
			}
		>
			{visibleRows.length === 0 ? (
				<PlainLine text={fitCell("No comments on this line.", contentWidth)} fg={colors.muted} />
			) : (
				visibleRows.map((row) => <CommentSegmentsLine key={row.key} segments={row.segments} />)
			)}
		</StandardModal>
	)
}
