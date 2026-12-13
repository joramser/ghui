import * as Atom from "effect/reactivity/Atom"

export type ViewMode = "list" | "detail" | "comments" | "diff" | "runs"
export const viewModeAtom = Atom.make<ViewMode>("list")
