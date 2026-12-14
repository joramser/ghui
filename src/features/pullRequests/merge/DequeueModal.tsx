import { colors } from "../../../preferences/colors.js"
import { Filler, fitCell, HintRow, PlainLine, standardModalDims, StandardModal } from "../../../ui/primitives.js"
import { shortRepoName } from "../presentation.js"
import type { DequeueModalState } from "../../../app/modals/types.js"

export const DequeueModal = ({
	state,
	modalWidth,
	modalHeight,
	offsetLeft,
	offsetTop,
	loadingIndicator,
}: {
	state: DequeueModalState
	modalWidth: number
	modalHeight: number
	offsetLeft: number
	offsetTop: number
	loadingIndicator: string
}) => {
	const { contentWidth, bodyHeight } = standardModalDims(modalWidth, modalHeight)
	const title = state.number ? `Dequeue  #${state.number}` : "Remove from merge queue"
	const subtitleText =
		state.branch && state.position !== null ? `Remove from ${state.branch} merge queue (position #${state.position}).` : "Remove this pull request from the merge queue."
	const rightText = state.running ? `${loadingIndicator} dequeuing` : "confirm"
	const repo = state.repository ? shortRepoName(state.repository) : ""
	const titleLines = [fitCell(repo, contentWidth), fitCell(state.title, contentWidth)]
	const topRows = Math.max(0, Math.floor((bodyHeight - titleLines.length - 2) / 2))
	const bottomRows = Math.max(0, bodyHeight - topRows - titleLines.length - 2)

	return (
		<StandardModal
			left={offsetLeft}
			top={offsetTop}
			width={modalWidth}
			height={modalHeight}
			title={title}
			titleFg={colors.error}
			headerRight={{ text: rightText, pending: state.running }}
			subtitle={<PlainLine text={fitCell(subtitleText, contentWidth)} fg={colors.muted} />}
			bodyPadding={1}
			footer={
				<HintRow
					items={[
						{ key: "enter", label: "dequeue" },
						{ key: "b", label: "cancel" },
					]}
				/>
			}
		>
			{state.error ? (
				<PlainLine text={fitCell(state.error, contentWidth)} fg={colors.error} />
			) : (
				<>
					<Filler rows={topRows} prefix="top" />
					<PlainLine text={titleLines[0]!} fg={colors.muted} />
					<PlainLine text={titleLines[1]!} fg={colors.text} bold />
					<Filler rows={bottomRows} prefix="bottom" />
				</>
			)}
		</StandardModal>
	)
}
