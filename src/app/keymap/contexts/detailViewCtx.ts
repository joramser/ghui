import type { DetailViewCtx } from "../detailView.ts"

export interface BuildDetailViewCtxInput {
	readonly halfPage: number
	readonly scrollDetailFullViewBy: (delta: number) => void
	readonly scrollDetailFullViewTo: (y: number) => void
	readonly runCommandById: (id: string) => void
}

export const buildDetailViewCtx = ({ halfPage, scrollDetailFullViewBy, scrollDetailFullViewTo, runCommandById }: BuildDetailViewCtxInput): DetailViewCtx => ({
	halfPage,
	scrollBy: scrollDetailFullViewBy,
	scrollTo: scrollDetailFullViewTo,
	closeDetail: () => runCommandById("detail.close"),
	openDiff: () => runCommandById("diff.open"),
	openRuns: () => runCommandById("runs.open"),
	openComments: () => runCommandById("comments.open"),
	openLabels: () => runCommandById("pull.labels"),
	refresh: () => runCommandById("pull.refresh"),
	openInBrowser: () => runCommandById("pull.open-browser"),
	openInEditor: () => runCommandById("pull.open-editor"),
	copyUrl: () => runCommandById("pull.copy-url"),
	copyMetadata: () => runCommandById("pull.copy-metadata"),
})
