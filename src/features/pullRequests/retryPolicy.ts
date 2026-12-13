import { isCommandTimeoutError } from "../../services/CommandRunner.js"
import { isGitHubRateLimitError } from "../../services/githubRateLimit.js"

export const shouldRetryPullRequestQueueFetch = (error: unknown): boolean => !isGitHubRateLimitError(error) && !isCommandTimeoutError(error)
