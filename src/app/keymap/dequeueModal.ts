import { context } from "@ghui/keymap"
import { confirmModalBindings } from "./helpers.js"

export interface DequeueModalCtx {
	readonly closeModal: () => void
	readonly confirmDequeue: () => void
}

const Dequeue = context<DequeueModalCtx>()

export const dequeueModalKeymap = Dequeue(
	...confirmModalBindings<DequeueModalCtx>({
		id: "dequeue-modal",
		close: (s) => s.closeModal(),
		confirm: { title: "Remove from merge queue", run: (s) => s.confirmDequeue() },
	}),
)
