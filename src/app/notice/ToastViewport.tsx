import { TextAttributes } from "@opentui/core"
import { colors, isHexColor, mixHex } from "../../preferences/colors.js"
import { fitCell, PlainLine, TextLine } from "../../ui/primitives.js"
import type { ToastItem, ToastTone } from "./atoms.js"
import { computeToastLayouts } from "./toasts.js"

export interface ToastViewportProps {
	readonly toasts: readonly ToastItem[]
	readonly terminalWidth: number
	readonly terminalHeight: number
	readonly onDismiss?: (id: number) => void
}

const blendBorder = (base: string, tint: string, amount: number): string => (isHexColor(base) && isHexColor(tint) ? mixHex(base, tint, amount) : base)

const toastStyle = (tone: ToastTone): { readonly icon: string; readonly accent: string; readonly border: string } => {
	switch (tone) {
		case "success":
			return {
				icon: "✓",
				accent: colors.status.approved,
				border: blendBorder(colors.separator, colors.status.approved, 0.5),
			}
		case "error":
			return {
				icon: "✕",
				accent: colors.error,
				border: blendBorder(colors.separator, colors.error, 0.65),
			}
		case "info":
			return {
				icon: "●",
				accent: colors.accent,
				border: blendBorder(colors.separator, colors.accent, 0.45),
			}
	}
}

export const ToastViewport = ({ toasts, terminalWidth, terminalHeight, onDismiss }: ToastViewportProps) => {
	const cards = computeToastLayouts(toasts, terminalWidth, terminalHeight)
	if (cards.length === 0) return null

	return (
		<>
			{cards.map((card) => {
				const style = toastStyle(card.toast.tone)
				const innerWidth = Math.max(1, card.width - 2)
				return (
					<box
						key={card.toast.id}
						position="absolute"
						left={card.left}
						top={card.top}
						width={card.width}
						height={card.height}
						zIndex={50}
						flexDirection="column"
						backgroundColor={colors.modalBackground}
						{...(onDismiss ? { onMouseDown: () => onDismiss(card.toast.id) } : {})}
					>
						<PlainLine text={`┌${"─".repeat(innerWidth)}┐`} fg={style.border} />
						{card.lines.map((line, index) => (
							<TextLine key={index} width={card.width}>
								<span fg={style.border}>{"│ "}</span>
								{index === 0 ? (
									<>
										<span fg={style.accent} attributes={TextAttributes.BOLD}>
											{style.icon}
										</span>
										<span fg={colors.text}>{` ${fitCell(line, card.textWidth)} `}</span>
									</>
								) : (
									<span fg={colors.text}>{`  ${fitCell(line, card.textWidth)} `}</span>
								)}
								<span fg={style.border}>│</span>
							</TextLine>
						))}
						<PlainLine text={`└${"─".repeat(innerWidth)}┘`} fg={style.border} />
					</box>
				)
			})}
		</>
	)
}
