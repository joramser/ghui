import { Data, Effect, Schedule } from "effect"
import * as Atom from "effect/reactivity/Atom"

export type RetryProgress = Data.TaggedEnum<{
	Idle: {}
	Retrying: { readonly attempt: number; readonly max: number }
}>

export const RetryProgress = Data.taggedEnum<RetryProgress>()
export const initialRetryProgress: RetryProgress = RetryProgress.Idle()

export const ITEM_QUEUE_FETCH_RETRIES = 6

export const retryItemQueueFirstPage = <A, E, R>(effect: Effect.Effect<A, E, R>, retryProgressAtom: Atom.Writable<RetryProgress>, shouldRetry: (error: E) => boolean) =>
	Effect.gen(function* () {
		yield* Atom.set(retryProgressAtom, initialRetryProgress)
		return yield* effect.pipe(
			Effect.tapError((error) =>
				shouldRetry(error)
					? Atom.update(retryProgressAtom, (current) =>
							RetryProgress.Retrying({
								attempt: Math.min(RetryProgress.$match(current, { Idle: () => 0, Retrying: ({ attempt }) => attempt }) + 1, ITEM_QUEUE_FETCH_RETRIES),
								max: ITEM_QUEUE_FETCH_RETRIES,
							}),
						)
					: Effect.void,
			),
			Effect.retry({ times: ITEM_QUEUE_FETCH_RETRIES, schedule: Schedule.exponential("300 millis", 2), while: shouldRetry }),
			Effect.ensuring(Atom.set(retryProgressAtom, initialRetryProgress)),
		)
	})
