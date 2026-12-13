import { allowedMergeMethodList } from "../../../features/pullRequests/model/domain.ts"
import { visibleMergeKinds } from "../../../features/pullRequests/model/mergeActions.ts"
import type { MergeModalState } from "../../modals/types.ts"
import type { MergeModalCtx } from "../mergeModal.ts"

export interface BuildMergeModalCtxInput {
	readonly mergeModal: MergeModalState
	readonly cancelOrCloseMergeModal: () => void
	readonly confirmMergeAction: () => void
	readonly cycleMergeMethod: (delta: -1 | 1) => void
	readonly moveMergeSelection: (delta: -1 | 1) => void
}

export const buildMergeModalCtx = ({ mergeModal, cancelOrCloseMergeModal, confirmMergeAction, cycleMergeMethod, moveMergeSelection }: BuildMergeModalCtxInput): MergeModalCtx => ({
	availableActionCount: mergeModal.error ? 0 : visibleMergeKinds(mergeModal.info, mergeModal.allowedMethods, mergeModal.selectedMethod).length,
	multipleMethodsAllowed: mergeModal.allowedMethods ? allowedMergeMethodList(mergeModal.allowedMethods).length > 1 : false,
	inConfirmMode: mergeModal.pendingConfirm !== null,
	closeOrBackOut: cancelOrCloseMergeModal,
	confirmMerge: confirmMergeAction,
	cycleMethod: cycleMergeMethod,
	moveSelection: moveMergeSelection,
})
