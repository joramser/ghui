import type { SubmitPullRequestReviewInput } from "../domain.js"
import { BrowserOpener } from "./BrowserOpener.js"
import { GitHubService } from "./GitHubService.js"
import { githubRuntime } from "./runtime.js"

export const submitPullRequestReviewAtom = githubRuntime.fn<SubmitPullRequestReviewInput>()((input) => GitHubService.use((github) => github.submitPullRequestReview(input)))
export const openUrlAtom = githubRuntime.fn<string>()((url) => BrowserOpener.use((browser) => browser.openUrl(url)))
