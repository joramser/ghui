import { Schema } from "effect"

export const DiffWhitespaceMode = Schema.Literals(["ignore", "show"])
export type DiffWhitespaceMode = Schema.Schema.Type<typeof DiffWhitespaceMode>
