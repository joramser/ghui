export interface TextRange {
	readonly start: number
	readonly end: number
}

const tokenize = (text: string) =>
	[...text.matchAll(/[\p{L}\p{M}\p{N}_$]+|\s+|[^\s]/gu)].map((match) => ({
		text: match[0],
		start: match.index,
		end: match.index + match[0].length,
	}))

export const wordDiff = (oldText: string, newText: string): readonly [readonly TextRange[], readonly TextRange[]] => {
	if (oldText === newText || Math.max(oldText.length, newText.length) > 500) return [[], []]
	const oldTokens = tokenize(oldText)
	const newTokens = tokenize(newText)
	const stride = newTokens.length + 1
	const cells = (oldTokens.length + 1) * stride
	if (cells > 25_000) return [[], []]
	const score = new Uint16Array(cells)
	const weight = (text: string) => text.replace(/\s/g, "").length
	for (let i = oldTokens.length - 1; i >= 0; i--) {
		for (let j = newTokens.length - 1; j >= 0; j--) {
			const index = i * stride + j
			const token = oldTokens[i]!.text
			score[index] = token === newTokens[j]!.text ? weight(token) + score[index + stride + 1]! : Math.max(score[index + stride]!, score[index + 1]!)
		}
	}
	if (score[0]! < 0.35 * Math.max(weight(oldText), weight(newText))) return [[], []]

	let i = 0
	let j = 0
	let oldStart = 0
	let newStart = 0
	const oldRanges: TextRange[] = []
	const newRanges: TextRange[] = []
	while (i < oldTokens.length && j < newTokens.length) {
		const oldToken = oldTokens[i]!
		const newToken = newTokens[j]!
		if (oldToken.text === newToken.text) {
			if (oldStart < oldToken.start) oldRanges.push({ start: oldStart, end: oldToken.start })
			if (newStart < newToken.start) newRanges.push({ start: newStart, end: newToken.start })
			oldStart = oldToken.end
			newStart = newToken.end
			i++
			j++
		} else if (score[(i + 1) * stride + j]! >= score[i * stride + j + 1]!) {
			i++
		} else {
			j++
		}
	}
	if (oldStart < oldText.length) oldRanges.push({ start: oldStart, end: oldText.length })
	if (newStart < newText.length) newRanges.push({ start: newStart, end: newText.length })
	return [oldRanges, newRanges]
}
