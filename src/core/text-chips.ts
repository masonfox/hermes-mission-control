// Text chips (design D5 "Chips"): splits WHY / detail text into plain text, absolute-path chips and error-code
// chips. Pure and deterministic; one left-to-right scan, longest match first at each position; never throws.
// Chips only change styling and copy-on-click: the text itself is never altered.
//
// Exact rule, tried in this order at each position:
// - Backticks: `…` (non-empty, closed on the same line) is one chip. Its value is the inner text, and it is a
//   path chip when the inner text starts with a path root (below), otherwise a code chip. The two backticks are
//   dropped (they are delimiters, not content). So concatenating every token's value reproduces the input exactly,
//   except that the backticks around backtick chips are missing. An unclosed or empty pair stays plain text.
// - Absolute paths: a root of `/`, `~/` or a drive letter (`C:\` / `C:/`), at the start of the text or after
//   whitespace, `(`, `"` or `'`. The path runs to the next whitespace. Trailing `.`, `,`, `;`, `:`, `)`, `"` and `'`
//   are then excluded. It needs at least two path separators (`/` or `\`) counting the root's own, so `/a/b`,
//   `~/x/y` and `C:\a\b` are chips and `/tmp` or relative `a/b` are not.
//   Spaces in the last segment: when the run ends at a space or tab (not a line break), nothing was trimmed off
//   its end, and its last segment has no `.<ext>`, the path extends to the first `.<ext>` (1 to 5 letters or
//   digits) followed by whitespace, `)`, `,`, `;`, `:` or the end, provided the added part spans at most 120
//   characters and contains no line break, separator or backtick. Otherwise the path stops at the whitespace.
// - Error codes (code chips), each a whole word: preceded by the start, whitespace or `(["'`, and followed by the
//   end, whitespace or one of `.,;:)]"'!?`:
//   * lower_snake with at least one underscore (`invalid_format`)
//   * UPPER_SNAKE with at least one underscore (`ERR_HTTP_HEADERS_SENT`)
//   * errno names: `E[A-Z]{3,}` that are a known POSIX errno (`ENOENT`); a closed list, so words such as `EPUB`
//     or `ERROR` are not chips
//   * `HTTP 4xx` / `HTTP 5xx` (spaces or tabs between, e.g. `HTTP 502`)

export type ChipKind = 'text' | 'path' | 'code'

export interface TextToken {
  kind: ChipKind
  value: string
}

/** The longest span the spaces-in-last-segment extension may add to a path. */
export const PATH_EXTENSION_SPAN = 120

const ERRNO = new Set(
  (
    'EACCES EADDRINUSE EADDRNOTAVAIL EAFNOSUPPORT EAGAIN EALREADY EBADF EBUSY ECANCELED ECHILD ECONNABORTED ' +
    'ECONNREFUSED ECONNRESET EDEADLK EDESTADDRREQ EDOM EDQUOT EEXIST EFAULT EFBIG EHOSTDOWN EHOSTUNREACH EIDRM ' +
    'EILSEQ EINPROGRESS EINTR EINVAL EISCONN EISDIR ELOOP EMFILE EMLINK EMSGSIZE ENAMETOOLONG ENETDOWN ENETRESET ' +
    'ENETUNREACH ENFILE ENOBUFS ENODATA ENODEV ENOENT ENOEXEC ENOLCK ENOMEM ENOMSG ENOPROTOOPT ENOSPC ENOSYS ' +
    'ENOTCONN ENOTDIR ENOTEMPTY ENOTFOUND ENOTSOCK ENOTSUP ENOTTY ENXIO EOPNOTSUPP EOVERFLOW EPERM EPIPE ' +
    'EPROTO EPROTONOSUPPORT EPROTOTYPE ERANGE EROFS ESHUTDOWN ESPIPE ESRCH ESTALE ETIMEDOUT ETXTBSY EWOULDBLOCK ' +
    'EXDEV'
  ).split(' ')
)

const LOWER_SNAKE = /[a-z][a-z0-9]*(?:_[a-z0-9]+)+/y
const UPPER_SNAKE = /[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+/y
const ERRNO_WORD = /E[A-Z]{3,}/y
const HTTP_CODE = /HTTP[ \t]+[45][0-9]{2}/y
const EXTENSION = /\.[A-Za-z0-9]{1,5}/g

const isSpace = (ch: string | undefined) => ch !== undefined && /\s/.test(ch)
const isSep = (ch: string | undefined) => ch === '/' || ch === '\\'

function pathStartOk(text: string, i: number): boolean {
  const prev = text[i - 1]
  return i === 0 || isSpace(prev) || prev === '(' || prev === '"' || prev === "'"
}

function codeStartOk(text: string, i: number): boolean {
  const prev = text[i - 1]
  return i === 0 || isSpace(prev) || (prev !== undefined && '(["\''.includes(prev))
}

function codeEndOk(text: string, end: number): boolean {
  const next = text[end]
  return next === undefined || isSpace(next) || '.,;:)]"\'!?'.includes(next)
}

/** Length of the path root at `i` (`/`, `~/`, `C:\`, `C:/`), or 0. */
function rootLength(text: string, i: number): number {
  const c = text[i]
  if (c === '/') return 1
  if (c === '~' && text[i + 1] === '/') return 2
  if (c !== undefined && /[A-Za-z]/.test(c) && text[i + 1] === ':' && isSep(text[i + 2])) return 3
  return 0
}

function countSeparators(s: string): number {
  let n = 0
  for (const ch of s) if (isSep(ch)) n++
  return n
}

/** End index (exclusive) of an absolute path starting at `i`, or -1. */
function matchPath(text: string, i: number): number {
  const root = rootLength(text, i)
  if (root === 0) return -1
  let end = i
  while (end < text.length && !isSpace(text[end])) end++
  const runEnd = end
  while (end > i && '.,;:)"\''.includes(text[end - 1] ?? '')) end--
  const path = text.slice(i, end)
  if (end - i <= root || countSeparators(path) < 2) return -1
  const lastSep = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
  const lastSegment = path.slice(lastSep + 1)
  const stopper = text[runEnd]
  if (end === runEnd && (stopper === ' ' || stopper === '\t') && !/\.[A-Za-z0-9]{1,5}$/.test(lastSegment)) {
    const window = text.slice(runEnd, runEnd + PATH_EXTENSION_SPAN)
    EXTENSION.lastIndex = 0
    for (let m = EXTENSION.exec(window); m !== null; m = EXTENSION.exec(window)) {
      const added = window.slice(0, m.index + m[0].length)
      if (/[\n\r/\\`]/.test(added)) break
      const after = text[runEnd + added.length]
      if (after === undefined || isSpace(after) || '),;:'.includes(after)) return runEnd + added.length
    }
  }
  return end
}

function stickyEnd(re: RegExp, text: string, i: number): number {
  re.lastIndex = i
  const m = re.exec(text)
  return m === null ? -1 : i + m[0].length
}

/** End index (exclusive) of an error code starting at `i`, or -1. */
function matchCode(text: string, i: number): number {
  if (!codeStartOk(text, i)) return -1
  const candidates = [stickyEnd(HTTP_CODE, text, i), stickyEnd(LOWER_SNAKE, text, i), stickyEnd(UPPER_SNAKE, text, i)]
  const errnoEnd = stickyEnd(ERRNO_WORD, text, i)
  if (errnoEnd > 0 && ERRNO.has(text.slice(i, errnoEnd))) candidates.push(errnoEnd)
  let best = -1
  for (const end of candidates) if (end > best && codeEndOk(text, end)) best = end
  return best
}

/** Splits `text` into text, path and code tokens (see header). Adjacent text is merged into one token. */
export function tokenize(text: string): TextToken[] {
  const out: TextToken[] = []
  let plainStart = 0
  const flush = (to: number) => {
    if (to > plainStart) out.push({ kind: 'text', value: text.slice(plainStart, to) })
  }
  let i = 0
  while (i < text.length) {
    const ch = text[i]
    if (ch === '`') {
      let close = i + 1
      while (close < text.length && text[close] !== '`' && text[close] !== '\n') close++
      if (text[close] === '`' && close > i + 1) {
        const inner = text.slice(i + 1, close)
        flush(i)
        out.push({ kind: rootLength(inner, 0) > 0 ? 'path' : 'code', value: inner })
        i = close + 1
        plainStart = i
        continue
      }
    }
    if (pathStartOk(text, i)) {
      const end = matchPath(text, i)
      if (end > i) {
        flush(i)
        out.push({ kind: 'path', value: text.slice(i, end) })
        i = end
        plainStart = i
        continue
      }
    }
    const codeEnd = matchCode(text, i)
    if (codeEnd > i) {
      flush(i)
      out.push({ kind: 'code', value: text.slice(i, codeEnd) })
      i = codeEnd
      plainStart = i
      continue
    }
    i++
  }
  flush(text.length)
  return out
}
