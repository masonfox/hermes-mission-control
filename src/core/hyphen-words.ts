// Hyphen-safe title wrapping for phone rows (improve-mobile-layout design D4): a hyphenated word such as
// "dead-man's" or "re-index" is kept on one line instead of breaking after the hyphen. The title is split on
// whitespace; each token with an internal hyphen (\w-\w) of at most MAX_KEEP characters is marked `keep`, so the UI
// wraps it in a `white-space: nowrap` span. Longer tokens (paths, slugs) are left to break anywhere, so they can never
// overflow a 390 px row. Whitespace runs are kept as their own segments, so joining every text gives the title back
// unchanged (copy and search see the same text).

/** The longest hyphenated token kept whole; longer ones may break so they cannot overflow at 390 px. */
export const MAX_KEEP = 24

export interface TitleSegment {
  text: string
  keep: boolean
}

const HYPHENATED = /\w-\w/

export function hyphenSegments(title: string): TitleSegment[] {
  return title
    .split(/(\s+)/)
    .filter(t => t !== '')
    .map(text => ({ text, keep: text.length <= MAX_KEEP && HYPHENATED.test(text) }))
}
