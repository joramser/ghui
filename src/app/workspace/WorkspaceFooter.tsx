import { colors } from "../../preferences/colors.js"
import { FooterHints, type HintsContext } from "./FooterHints.js"

export type WorkspaceFooterProps = HintsContext

export const WorkspaceFooter = (props: WorkspaceFooterProps) => (
	<box paddingLeft={1} paddingRight={1} backgroundColor={colors.background}>
		<FooterHints {...props} />
	</box>
)
