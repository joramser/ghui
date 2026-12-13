import { Schema } from "effect"

export const avatarModes = ["auto", "off", "blocks"] as const
export const AvatarMode = Schema.Literals(avatarModes)
export type AvatarMode = (typeof avatarModes)[number]
