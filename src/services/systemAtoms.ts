import { BrowserOpener } from "./BrowserOpener.js"
import { githubRuntime } from "./runtime.js"

export const openUrlAtom = githubRuntime.fn<string>()((url) => BrowserOpener.use((browser) => browser.openUrl(url)))
