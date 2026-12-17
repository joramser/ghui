import { viewModeAtom } from "../workspace/viewMode.js"
import { Effect } from "effect"
import * as Atom from "effect/reactivity/Atom"
import { errorMessage } from "../../errors.js"
import { BrowserOpener } from "../../services/BrowserOpener.js"
import { Clipboard } from "../../services/Clipboard.js"
import { EditorOpener } from "../../services/EditorOpener.js"
import { GitHubService } from "../../services/github/GitHubService.js"
import { avatarModeAtom } from "../../preferences/themeAtoms.js"
import { saveStoredAvatarMode, saveStoredDiffWhitespaceMode } from "../../preferences/themeStore.js"
import { selectedCommentKeyAtom } from "../../features/pullRequests/comments/atoms.js"
import { detailScrollOffsetAtom } from "../../features/pullRequests/detail/atoms.js"
import { diffCommentRangeStartIndexAtom, diffRenderViewAtom, diffWhitespaceModeAtom, diffWrapModeAtom } from "../../features/pullRequests/diff/atoms.js"
import { pullRequestRunsFor, runDetailSelectionAtom, runsKey, runsListSelectionAtom, selectedRunIdAtom } from "../../features/pullRequests/runs/atoms.js"
import { filterDraftAtom, filterModeAtom, filterQueryAtom } from "../../features/pullRequests/filter/atoms.js"
import { activeModalAtom } from "../modals/atoms.js"
import { submitReviewOptions } from "../../features/pullRequests/comments/reviewOptions.js"
import { initialCommandPaletteState, initialCommentModalState, Modal } from "../modals/types.js"
import { pushToastEffect } from "../notice/toasts.js"
import { type PullRequestUserQueueMode, pullRequestQueueModes } from "../../features/pullRequests/model/domain.js"
import { pullRequestMetadataText } from "../../features/pullRequests/presentation.js"
import { labelCacheAtom, selectedPullRequestAtom } from "../../features/pullRequests/atoms.js"
import { commandRuntimeAtom } from "./runtimeAtom.js"
import {
	changedFilesReasonAtom,
	changedFilesSubtitleAtom,
	detailCloseDisabledReasonAtom,
	diffCloseDisabledReasonAtom,
	diffCommentAnchorSubtitleAtom,
	diffFileSubtitleAtom,
	diffOpenCommentTargetTitleAtom,
	diffOpenRequiredReasonAtom,
	diffReloadDisabledReasonAtom,
	diffThreadReasonAtom,
	diffThreadSubtitleAtom,
	diffToggleRangeTitleAtom,
	filterClearDisabledReasonAtom,
	loadMoreDisabledReasonAtom,
	loadMoreSubtitleAtom,
	noOpenPullRequestReasonAtom,
	noPullRequestReasonAtom,
	noSelectedItemReasonAtom,
	notInMergeQueueReasonAtom,
	ownCommentReasonAtom,
	pullRequestRefreshTitleAtom,
	selectedCommentReasonAtom,
	selectedCommentSubjectAtom,
	selectedDiffLineReasonAtom,
	selectedItemLabelAtom,
	selectedPullRequestLabelAtom,
	queueViewAlreadyActiveReasonAtom,
	queueViewSubtitleAtom,
	queueViewTitleFor,
	runsCloseDisabledReasonAtom,
} from "./derivations.js"
import { invokeHandoff } from "./handoffs.js"
import { defineCommand, type CommandDefinition } from "./registry.js"

const queueModeHandoffKey = (mode: PullRequestUserQueueMode) => {
	switch (mode) {
		case "authored":
			return "viewAuthored" as const
		case "assigned":
			return "viewAssigned" as const
		case "mergeQueue":
			return "viewMergeQueue" as const
	}
}

const queueViewTitle = (mode: PullRequestUserQueueMode) => {
	if (mode === "authored") return "Show My PRs"
	if (mode === "mergeQueue") return "Show Merge Queue"
	return queueViewTitleFor(mode)
}

const queueViewCommands = pullRequestQueueModes.map((mode): CommandDefinition =>
	defineCommand({
		id: `view.${mode}`,
		title: queueViewTitle(mode),
		scope: "View",
		subtitle: queueViewSubtitleAtom(mode),
		keywords: mode === "mergeQueue" ? ["merge", "queue", "view", "mergeQueue"] : [mode, "queue", "view"],
		disabledReason: queueViewAlreadyActiveReasonAtom(mode),
		run: Effect.sync(() => invokeHandoff(queueModeHandoffKey(mode))),
	}),
)

const flashErrorEffect = (error: unknown) => pushToastEffect(errorMessage(error), "error")

export const globalCommands: readonly CommandDefinition[] = [
	defineCommand({
		id: "command.open",
		title: "Open command palette",
		scope: "Global",
		subtitle: "Search every available route through ghui",
		shortcut: "ctrl-p/cmd-k/?",
		keywords: ["palette", "commands", "deck", "help", "keys", "keyboard", "shortcuts"],
		run: Atom.set(activeModalAtom, Modal.CommandPalette(initialCommandPaletteState)),
	}),
	defineCommand({
		id: "filter.open",
		title: "Filter pull requests",
		scope: "Global",
		subtitle: "Search the visible pull requests",
		shortcut: "/",
		keywords: ["search"],
		run: Effect.gen(function* () {
			const query = yield* Atom.get(filterQueryAtom)
			yield* Atom.set(viewModeAtom, "list")
			yield* Atom.set(filterDraftAtom, query)
			yield* Atom.set(filterModeAtom, true)
		}),
	}),
	defineCommand({
		id: "filter.clear",
		title: "Clear filter",
		scope: "Global",
		subtitle: "Show every pull request in the current view",
		shortcut: "b",
		disabledReason: filterClearDisabledReasonAtom,
		run: Effect.gen(function* () {
			yield* Atom.set(filterQueryAtom, "")
			yield* Atom.set(filterDraftAtom, "")
			yield* Atom.set(filterModeAtom, false)
		}),
	}),

	// === Detail / diff toggles ===
	defineCommand({
		id: "detail.open",
		title: "Open details",
		scope: "View",
		subtitle: selectedItemLabelAtom,
		shortcut: "enter",
		disabledReason: noSelectedItemReasonAtom,
		run: Effect.gen(function* () {
			yield* Atom.set(viewModeAtom, "detail")
			yield* Atom.set(detailScrollOffsetAtom, 0)
		}),
	}),
	defineCommand({
		id: "detail.close",
		title: "Close details view",
		scope: "Pull request",
		subtitle: "Return to the queue",
		shortcut: "b",
		disabledReason: detailCloseDisabledReasonAtom,
		run: Effect.gen(function* () {
			yield* Atom.set(viewModeAtom, "list")
			yield* Atom.set(detailScrollOffsetAtom, 0)
		}),
	}),
	// === Diff render-mode toggles ===
	// These three preserve the user's scroll position across the re-render
	// they trigger by calling the "preserveDiffLocation" handoff *synchronously*
	// before the atom write. The diff-location-preservation hook captured
	// the pre-mutation anchor + screenOffset at that moment.
	defineCommand({
		id: "diff.toggle-view",
		title: "Toggle diff split/unified view",
		scope: "Diff",
		subtitle: Atom.make((get) => (get(diffRenderViewAtom) === "split" ? "Switch to unified view" : "Switch to split view")),
		shortcut: "shift-v",
		disabledReason: diffOpenRequiredReasonAtom,
		run: Effect.gen(function* () {
			yield* Effect.sync(() => invokeHandoff("preserveDiffLocation"))
			yield* Atom.update(diffRenderViewAtom, (current) => (current === "split" ? "unified" : "split"))
		}),
	}),
	defineCommand({
		id: "diff.toggle-wrap",
		title: "Toggle diff word wrap",
		scope: "Diff",
		subtitle: Atom.make((get) => (get(diffWrapModeAtom) === "none" ? "Wrap long diff lines" : "Keep diff lines unwrapped")),
		shortcut: "w",
		disabledReason: diffOpenRequiredReasonAtom,
		run: Effect.gen(function* () {
			yield* Effect.sync(() => invokeHandoff("preserveDiffLocation"))
			yield* Atom.update(diffWrapModeAtom, (current) => (current === "none" ? "word" : "none"))
		}),
	}),
	defineCommand({
		id: "diff.toggle-whitespace",
		title: Atom.make((get) => (get(diffWhitespaceModeAtom) === "ignore" ? "Show whitespace changes" : "Ignore whitespace changes")),
		scope: "Diff",
		subtitle: Atom.make((get) => (get(diffWhitespaceModeAtom) === "ignore" ? "Display the original GitHub patch" : "Hide whitespace-only line changes")),
		disabledReason: diffOpenRequiredReasonAtom,
		keywords: ["whitespace", "spacing", "ignore", "show"],
		run: Effect.gen(function* () {
			yield* Effect.sync(() => invokeHandoff("preserveDiffLocation"))
			const current = yield* Atom.get(diffWhitespaceModeAtom)
			const next = current === "ignore" ? "show" : "ignore"
			yield* Atom.set(diffWhitespaceModeAtom, next)
			yield* saveStoredDiffWhitespaceMode(next)
		}),
	}),

	defineCommand({
		id: "diff.close",
		title: "Close diff view",
		scope: "Diff",
		subtitle: "Return to the queue or detail view",
		shortcut: "b",
		disabledReason: diffCloseDisabledReasonAtom,
		run: Effect.gen(function* () {
			yield* Atom.set(viewModeAtom, "list")
			yield* Atom.set(diffCommentRangeStartIndexAtom, null)
		}),
	}),

	// === Runs cluster (per-PR workflow runs view) ===
	defineCommand({
		id: "runs.open",
		title: "Open workflow runs",
		scope: "Runs",
		subtitle: selectedPullRequestLabelAtom,
		shortcut: "a",
		keywords: ["actions", "ci", "workflow", "checks", "runs", "jobs"],
		disabledReason: noPullRequestReasonAtom,
		run: Effect.gen(function* () {
			const pr = yield* Atom.get(selectedPullRequestAtom)
			if (!pr) return
			yield* Atom.set(selectedRunIdAtom, null)
			yield* Atom.set(runsListSelectionAtom, 0)
			yield* Atom.set(runDetailSelectionAtom, 0)
			yield* Atom.set(viewModeAtom, "runs")
		}),
	}),
	defineCommand({
		id: "runs.close",
		title: "Close workflow runs",
		scope: "Runs",
		subtitle: "Return to the pull request",
		shortcut: "b",
		disabledReason: runsCloseDisabledReasonAtom,
		run: Effect.gen(function* () {
			yield* Atom.set(viewModeAtom, "list")
			yield* Atom.set(selectedRunIdAtom, null)
		}),
	}),
	defineCommand({
		id: "runs.refresh",
		title: "Refresh workflow runs",
		scope: "Runs",
		subtitle: selectedPullRequestLabelAtom,
		shortcut: "r",
		disabledReason: runsCloseDisabledReasonAtom,
		run: Effect.gen(function* () {
			const pr = yield* Atom.get(selectedPullRequestAtom)
			if (!pr) return
			yield* Atom.refresh(pullRequestRunsFor(runsKey(pr)))
		}),
	}),
	// === Modal openers (selection-seeded) ===
	defineCommand({
		id: "pull.close",
		title: "Close pull request",
		scope: "Pull request",
		subtitle: selectedPullRequestLabelAtom,
		disabledReason: noOpenPullRequestReasonAtom,
		run: Effect.gen(function* () {
			const pr = yield* Atom.get(selectedPullRequestAtom)
			if (!pr || pr.state !== "open") return
			yield* Atom.set(
				activeModalAtom,
				Modal.Close({
					kind: "pullRequest",
					repository: pr.repository,
					number: pr.number,
					title: pr.title,
					url: pr.url,
					running: false,
					error: null,
				}),
			)
		}),
	}),
	defineCommand({
		id: "pull.dequeue",
		title: "Remove from merge queue",
		scope: "Pull request",
		subtitle: selectedPullRequestLabelAtom,
		shortcut: "x",
		keywords: ["merge", "queue", "dequeue", "remove", "cancel"],
		disabledReason: notInMergeQueueReasonAtom,
		run: Effect.gen(function* () {
			const pr = yield* Atom.get(selectedPullRequestAtom)
			if (!pr?.mergeQueue) return
			yield* Atom.set(
				activeModalAtom,
				Modal.Dequeue({
					repository: pr.repository,
					number: pr.number,
					title: pr.title,
					url: pr.url,
					pullRequestId: pr.mergeQueue.pullRequestId,
					position: pr.mergeQueue.position,
					branch: pr.mergeQueue.branch,
					running: false,
					error: null,
				}),
			)
		}),
	}),

	// === Pull request state / review modals ===
	defineCommand({
		id: "pull.toggle-draft",
		title: Atom.make((get) => (get(selectedPullRequestAtom)?.reviewStatus === "draft" ? "Mark ready for review" : "Convert to draft")),
		scope: "Pull request",
		subtitle: selectedPullRequestLabelAtom,
		disabledReason: noOpenPullRequestReasonAtom,
		keywords: ["state", "ready"],
		run: Effect.gen(function* () {
			const pr = yield* Atom.get(selectedPullRequestAtom)
			if (!pr || pr.state !== "open") return
			const isDraft = pr.reviewStatus === "draft"
			yield* Atom.set(
				activeModalAtom,
				Modal.PullRequestState({
					repository: pr.repository,
					number: pr.number,
					title: pr.title,
					url: pr.url,
					isDraft,
					selectedIsDraft: !isDraft,
					running: false,
					error: null,
				}),
			)
		}),
	}),
	defineCommand({
		id: "pull.submit-review",
		title: "Review pull request",
		scope: "Pull request",
		subtitle: selectedPullRequestLabelAtom,
		disabledReason: noOpenPullRequestReasonAtom,
		keywords: ["review", "approve", "request changes", "comment"],
		run: Effect.gen(function* () {
			const pr = yield* Atom.get(selectedPullRequestAtom)
			if (!pr || pr.state !== "open") return
			const selectedIndex = Math.max(
				0,
				submitReviewOptions.findIndex((option) => option.event === "APPROVE"),
			)
			yield* Atom.set(
				activeModalAtom,
				Modal.SubmitReview({
					repository: pr.repository,
					number: pr.number,
					focus: "action",
					selectedIndex,
					body: "",
					cursor: 0,
					running: false,
					error: null,
				}),
			)
		}),
	}),
	defineCommand({
		id: "comments.new",
		title: "New comment",
		scope: "Comments",
		subtitle: selectedItemLabelAtom,
		shortcut: "a",
		keywords: ["add", "post", "issue comment"],
		disabledReason: noSelectedItemReasonAtom,
		run: Effect.gen(function* () {
			const subject = yield* Atom.get(selectedCommentSubjectAtom)
			const key = yield* Atom.get(selectedCommentKeyAtom)
			if (!subject || !key) return
			yield* Atom.set(
				activeModalAtom,
				Modal.Comment({
					...initialCommentModalState,
					target: { kind: "issue", subject: { repository: subject.repository, number: subject.number, key } },
				}),
			)
		}),
	}),
	defineCommand({
		id: "pull.labels",
		title: "Manage labels",
		scope: "Labels",
		subtitle: selectedItemLabelAtom,
		shortcut: "t",
		keywords: ["tags", "tag"],
		disabledReason: noSelectedItemReasonAtom,
		run: Effect.gen(function* () {
			const subject = yield* Atom.get(selectedCommentSubjectAtom)
			if (!subject) return
			const repository = subject.repository
			const target = { kind: "pullRequest" as const, repository, number: subject.number, url: subject.url, labels: subject.labels }
			const cache = yield* Atom.get(labelCacheAtom)
			const cached = cache[repository]
			if (cached) {
				yield* Atom.set(activeModalAtom, Modal.Label({ repository, target, query: "", selectedIndex: 0, availableLabels: cached, loading: false }))
				return
			}
			yield* Atom.set(activeModalAtom, Modal.Label({ repository, target, query: "", selectedIndex: 0, availableLabels: [], loading: true }))
			yield* GitHubService.use((github) => github.listRepoLabels(repository)).pipe(
				Effect.flatMap((labels) =>
					Effect.gen(function* () {
						const normalized = labels.map((label) => ({ name: label.name, color: label.color ?? null }))
						yield* Atom.update(labelCacheAtom, (current) => ({ ...current, [repository]: normalized }))
						yield* Atom.update(activeModalAtom, (current) =>
							Modal.$is("Label")(current) && current.repository === repository ? Modal.Label({ ...current, availableLabels: normalized, loading: false }) : current,
						)
					}),
				),
				Effect.catch((error) =>
					Effect.gen(function* () {
						yield* Atom.update(activeModalAtom, (current) =>
							Modal.$is("Label")(current) && current.repository === repository ? Modal.Label({ ...current, loading: false }) : current,
						)
						yield* flashErrorEffect(error)
					}),
				),
			)
		}),
	}),

	// === System / system-service commands ===
	defineCommand({
		id: "pull.open-browser",
		title: "Open pull request in browser",
		scope: "Pull request",
		subtitle: selectedPullRequestLabelAtom,
		shortcut: "o",
		keywords: ["github", "web"],
		disabledReason: noPullRequestReasonAtom,
		run: Effect.gen(function* () {
			const pr = yield* Atom.get(selectedPullRequestAtom)
			if (!pr) return
			yield* BrowserOpener.use((opener) => opener.openPullRequest(pr)).pipe(Effect.catch(flashErrorEffect))
		}),
	}),
	defineCommand({
		id: "pull.open-editor",
		title: "Open pull request in editor",
		scope: "Pull request",
		subtitle: selectedPullRequestLabelAtom,
		shortcut: "e",
		keywords: ["nvim", "neovim", "editor", "vscode", "code", "diffview", "review", "checkout"],
		disabledReason: noPullRequestReasonAtom,
		run: Effect.gen(function* () {
			const pr = yield* Atom.get(selectedPullRequestAtom)
			if (!pr) return
			yield* EditorOpener.use((opener) => opener.openPullRequest(pr)).pipe(Effect.catch(flashErrorEffect))
		}),
	}),
	defineCommand({
		id: "pull.copy-url",
		title: "Copy pull request URL",
		scope: "Pull request",
		subtitle: selectedPullRequestLabelAtom,
		shortcut: "y",
		keywords: ["clipboard", "link", "github"],
		disabledReason: noPullRequestReasonAtom,
		run: Effect.gen(function* () {
			const pr = yield* Atom.get(selectedPullRequestAtom)
			if (!pr) return
			yield* Clipboard.use((clipboard) => clipboard.copy(pr.url)).pipe(
				Effect.tap(() => pushToastEffect("Pull request URL copied", "success")),
				Effect.catch(flashErrorEffect),
			)
		}),
	}),
	defineCommand({
		id: "pull.copy-metadata",
		title: "Copy pull request metadata",
		scope: "Pull request",
		subtitle: selectedPullRequestLabelAtom,
		shortcut: "shift+y",
		keywords: ["clipboard", "url", "title", "summary"],
		disabledReason: noPullRequestReasonAtom,
		run: Effect.gen(function* () {
			const pr = yield* Atom.get(selectedPullRequestAtom)
			if (!pr) return
			const text = pullRequestMetadataText(pr)
			yield* Clipboard.use((clipboard) => clipboard.copy(text)).pipe(
				Effect.tap(() => pushToastEffect("Pull request metadata copied", "success")),
				Effect.catch(flashErrorEffect),
			)
		}),
	}),
	// === Pull-request lifecycle (hook-bound via handoff) ===
	defineCommand({
		id: "pull.refresh",
		title: pullRequestRefreshTitleAtom,
		scope: "Global",
		subtitle: "Fetch the latest queue from GitHub",
		shortcut: "r",
		keywords: ["reload", "sync"],
		run: Effect.sync(() => invokeHandoff("refreshPullRequests")),
	}),
	defineCommand({
		id: "pull.load-more",
		title: "Load more pull requests",
		scope: "Navigation",
		subtitle: loadMoreSubtitleAtom,
		disabledReason: loadMoreDisabledReasonAtom,
		keywords: ["next page", "pagination", "more"],
		run: Effect.sync(() => invokeHandoff("loadMorePullRequests")),
	}),
	defineCommand({
		id: "pull.merge",
		title: "Merge pull request",
		scope: "Pull request",
		subtitle: selectedPullRequestLabelAtom,
		disabledReason: noPullRequestReasonAtom,
		keywords: ["auto merge", "squash"],
		run: Effect.sync(() => invokeHandoff("openMergeModal")),
	}),

	// === Theme / repository pickers ===
	defineCommand({
		id: "theme.open",
		title: "Choose theme",
		scope: "Global",
		subtitle: "Preview and persist a terminal color theme",
		keywords: ["colors", "appearance"],
		run: Effect.sync(() => invokeHandoff("openThemeModal")),
	}),
	defineCommand({
		id: "ui.toggle-avatars",
		title: Atom.make((get) => (get(avatarModeAtom) === "off" ? "Enable terminal avatars" : "Disable terminal avatars")),
		scope: "Global",
		subtitle: Atom.make((get) => (get(avatarModeAtom) === "off" ? "Show inline author avatars when supported" : "Hide inline author avatars")),
		keywords: ["avatar", "avatars", "image", "images", "kitty", "sixel"],
		run: Effect.gen(function* () {
			const current = yield* Atom.get(avatarModeAtom)
			const next = current === "off" ? "auto" : "off"
			yield* Atom.set(avatarModeAtom, next)
			yield* saveStoredAvatarMode(next).pipe(Effect.catch(flashErrorEffect))
			yield* pushToastEffect(next === "off" ? "Avatars disabled" : "Avatars enabled (auto)", "info")
		}),
	}),

	// === Comments / diff entry points (hook-bound) ===
	defineCommand({
		id: "comments.open",
		title: "Open comments",
		scope: "Comments",
		subtitle: selectedItemLabelAtom,
		shortcut: "c",
		keywords: ["conversation", "discussion", "review"],
		disabledReason: noSelectedItemReasonAtom,
		run: Effect.sync(() => invokeHandoff("openCommentsView")),
	}),
	defineCommand({
		id: "diff.open",
		title: "Open diff",
		scope: "Diff",
		subtitle: selectedPullRequestLabelAtom,
		shortcut: "d",
		disabledReason: noPullRequestReasonAtom,
		keywords: ["files", "patch"],
		run: Effect.sync(() => invokeHandoff("openDiffView")),
	}),

	// === View switches ===
	...queueViewCommands,

	// === Diff cluster ===
	defineCommand({
		id: "diff.reload",
		title: "Reload diff",
		scope: "Diff",
		subtitle: selectedPullRequestLabelAtom,
		shortcut: "r",
		disabledReason: diffReloadDisabledReasonAtom,
		keywords: ["refresh", "comments"],
		run: Effect.sync(() => invokeHandoff("reloadDiff")),
	}),
	defineCommand({
		id: "diff.changed-files",
		title: "Open changed files navigator",
		scope: "Diff",
		subtitle: changedFilesSubtitleAtom,
		shortcut: "f",
		disabledReason: changedFilesReasonAtom,
		keywords: ["files", "navigator", "search"],
		run: Effect.sync(() => invokeHandoff("openChangedFilesModal")),
	}),
	defineCommand({
		id: "diff.toggle-file-panel",
		title: "Toggle file panel",
		scope: "Diff",
		shortcut: "shift+f",
		keywords: ["files", "panel", "sidebar", "toggle"],
		run: Effect.sync(() => invokeHandoff("toggleDiffFilePanel")),
	}),
	defineCommand({
		id: "diff.next-file",
		title: "Next diff file",
		scope: "Diff",
		subtitle: diffFileSubtitleAtom,
		shortcut: "]",
		disabledReason: changedFilesReasonAtom,
		run: Effect.sync(() => invokeHandoff("jumpDiffFileNext")),
	}),
	defineCommand({
		id: "diff.previous-file",
		title: "Previous diff file",
		scope: "Diff",
		subtitle: diffFileSubtitleAtom,
		shortcut: "[",
		disabledReason: changedFilesReasonAtom,
		run: Effect.sync(() => invokeHandoff("jumpDiffFilePrevious")),
	}),
	defineCommand({
		id: "diff.next-hunk",
		title: "Next diff hunk",
		scope: "Diff",
		subtitle: diffCommentAnchorSubtitleAtom,
		shortcut: "}",
		disabledReason: changedFilesReasonAtom,
		keywords: ["hunk", "change", "jump"],
		run: Effect.sync(() => invokeHandoff("jumpDiffHunkNext")),
	}),
	defineCommand({
		id: "diff.previous-hunk",
		title: "Previous diff hunk",
		scope: "Diff",
		subtitle: diffCommentAnchorSubtitleAtom,
		shortcut: "{",
		disabledReason: changedFilesReasonAtom,
		keywords: ["hunk", "change", "jump"],
		run: Effect.sync(() => invokeHandoff("jumpDiffHunkPrevious")),
	}),
	defineCommand({
		id: "diff.copy-lines",
		title: "Copy selected diff line or range",
		scope: "Diff",
		subtitle: diffCommentAnchorSubtitleAtom,
		shortcut: "y",
		disabledReason: selectedDiffLineReasonAtom,
		keywords: ["clipboard", "yank", "copy", "code"],
		run: Effect.gen(function* () {
			const { selectedDiffCopyText, selectedDiffCopyLineCount } = yield* Atom.get(commandRuntimeAtom)
			if (selectedDiffCopyText === null) return
			const label = selectedDiffCopyLineCount > 1 ? `Copied ${selectedDiffCopyLineCount} lines` : "Copied line"
			yield* Clipboard.use((clipboard) => clipboard.copy(selectedDiffCopyText)).pipe(
				Effect.tap(() => pushToastEffect(label, "success")),
				Effect.catch(flashErrorEffect),
			)
		}),
	}),
	defineCommand({
		id: "diff.open-comment-target",
		title: diffOpenCommentTargetTitleAtom,
		scope: "Diff",
		subtitle: diffCommentAnchorSubtitleAtom,
		shortcut: "enter",
		disabledReason: selectedDiffLineReasonAtom,
		keywords: ["review", "comment", "thread", "line"],
		run: Effect.sync(() => invokeHandoff("openSelectedDiffComment")),
	}),
	defineCommand({
		id: "diff.toggle-range",
		title: diffToggleRangeTitleAtom,
		scope: "Diff",
		subtitle: diffCommentAnchorSubtitleAtom,
		shortcut: "v",
		disabledReason: selectedDiffLineReasonAtom,
		keywords: ["review", "comment", "range", "visual"],
		run: Effect.sync(() => invokeHandoff("toggleDiffCommentRange")),
	}),
	defineCommand({
		id: "diff.next-thread",
		title: "Next diff thread",
		scope: "Diff",
		subtitle: diffThreadSubtitleAtom,
		shortcut: "n",
		disabledReason: diffThreadReasonAtom,
		keywords: ["review", "comment", "thread"],
		run: Effect.sync(() => invokeHandoff("moveDiffCommentThreadNext")),
	}),
	defineCommand({
		id: "diff.previous-thread",
		title: "Previous diff thread",
		scope: "Diff",
		subtitle: diffThreadSubtitleAtom,
		shortcut: "p",
		disabledReason: diffThreadReasonAtom,
		keywords: ["review", "comment", "thread"],
		run: Effect.sync(() => invokeHandoff("moveDiffCommentThreadPrevious")),
	}),
	defineCommand({
		id: "diff.add-comment",
		title: "Add comment on selected diff line",
		scope: "Diff",
		subtitle: diffCommentAnchorSubtitleAtom,
		disabledReason: selectedDiffLineReasonAtom,
		keywords: ["review", "reply"],
		run: Effect.sync(() => invokeHandoff("openDiffCommentModal")),
	}),

	// === Comment mutations ===
	defineCommand({
		id: "comments.reply",
		title: "Reply to comment",
		scope: "Comments",
		subtitle: selectedItemLabelAtom,
		shortcut: "shift-r",
		disabledReason: selectedCommentReasonAtom,
		keywords: ["respond", "thread"],
		run: Effect.sync(() => invokeHandoff("openReplyToSelectedComment")),
	}),
	defineCommand({
		id: "comments.edit",
		title: "Edit comment",
		scope: "Comments",
		subtitle: selectedItemLabelAtom,
		shortcut: "e",
		disabledReason: ownCommentReasonAtom,
		keywords: ["update", "modify", "rewrite"],
		run: Effect.sync(() => invokeHandoff("openEditSelectedComment")),
	}),
	defineCommand({
		id: "comments.delete",
		title: "Delete comment",
		scope: "Comments",
		subtitle: selectedItemLabelAtom,
		shortcut: "x",
		disabledReason: ownCommentReasonAtom,
		keywords: ["remove", "destroy"],
		run: Effect.sync(() => invokeHandoff("openDeleteSelectedComment")),
	}),

	defineCommand({
		id: "app.quit",
		title: "Quit ghui",
		scope: "System",
		subtitle: "Leave the terminal UI",
		shortcut: "q",
		keywords: ["exit"],
		run: Effect.sync(() => invokeHandoff("quit")),
	}),
]
