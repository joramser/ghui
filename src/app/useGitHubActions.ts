import { RegistryContext, useAtomSet } from "@effect/atom-react"
import { Effect } from "effect"
import * as AtomRegistry from "effect/reactivity/AtomRegistry"
import { useCallback, useContext } from "react"
import {
	addPullRequestLabelAtom,
	closePullRequestAtom,
	dequeuePullRequestAtom,
	pruneCacheAtom,
	removePullRequestLabelAtom,
	toggleDraftAtom,
} from "../features/pullRequests/atoms.js"
import { pullRequestCommentsFor, submitPullRequestReviewAtom } from "../features/pullRequests/comments/atoms.js"
import { openUrlAtom } from "../services/systemAtoms.js"

export const useGitHubActions = () => {
	const registry = useContext(RegistryContext)
	const addPullRequestLabel = useAtomSet(addPullRequestLabelAtom, { mode: "promise" })
	const removePullRequestLabel = useAtomSet(removePullRequestLabelAtom, { mode: "promise" })
	const toggleDraftStatus = useAtomSet(toggleDraftAtom, { mode: "promise" })
	const listPullRequestComments = useCallback(
		(input: { readonly repository: string; readonly number: number }) => {
			const atom = pullRequestCommentsFor(`${input.repository}\u0000${input.number}`)
			registry.refresh(atom)
			return Effect.runPromise(AtomRegistry.getResult(registry, atom, { suspendOnWaiting: true }))
		},
		[registry],
	)
	const pruneCache = useAtomSet(pruneCacheAtom, { mode: "promise" })
	const closePullRequest = useAtomSet(closePullRequestAtom, { mode: "promise" })
	const dequeuePullRequest = useAtomSet(dequeuePullRequestAtom, { mode: "promise" })
	const submitPullRequestReview = useAtomSet(submitPullRequestReviewAtom, { mode: "promise" })
	const openUrl = useAtomSet(openUrlAtom, { mode: "promise" })
	return {
		addPullRequestLabel,
		removePullRequestLabel,
		toggleDraftStatus,
		listPullRequestComments,
		pruneCache,
		closePullRequest,
		dequeuePullRequest,
		submitPullRequestReview,
		openUrl,
	}
}
