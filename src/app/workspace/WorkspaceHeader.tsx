import { TextAttributes } from "@opentui/core"
import { colors } from "../../preferences/colors.js"
import { fitCell, TextLine } from "../../ui/primitives.js"

export interface WorkspaceHeaderProps {
	readonly homeCrumb: string
	readonly headerLeftWidth: number
}

export const WorkspaceHeader = ({ homeCrumb, headerLeftWidth }: WorkspaceHeaderProps) => (
	<TextLine width={headerLeftWidth}>
		<span fg={colors.text} attributes={TextAttributes.BOLD}>
			{fitCell(homeCrumb, headerLeftWidth)}
		</span>
	</TextLine>
)
