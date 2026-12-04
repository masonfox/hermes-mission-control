// render-report-markdown: the report body renderer (src/ui/markdown.tsx). The module is bundled with the fake React
// runtime, so the output is a plain element tree that is serialized to a string here and asserted on. The sanitizing
// guarantee is structural: no element type outside a fixed allow-list, no dangerouslySetInnerHTML or on* props, and
// only http(s)/mailto link targets.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'

interface El {
  type: unknown
  props: Record<string, unknown>
}
interface Mod {
  renderMarkdown: (text: string) => unknown[]
  safeHref: (raw: string) => string | null
}

const ALLOWED = new Set([
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'ul',
  'ol',
  'li',
  'input',
  'a',
  'strong',
  'em',
  'del',
  'code',
  'pre',
  'blockquote',
  'hr',
  'br',
  'div',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td'
])

async function load(): Promise<Mod> {
  const fakes = resolve('tests/ts/fakes')
  const alias: Record<string, string> = {
    react: join(fakes, 'react.ts'),
    'react/jsx-runtime': join(fakes, 'jsx-runtime.ts')
  }
  const out = await build({
    entryPoints: [resolve('src/ui/markdown.tsx')],
    bundle: true,
    format: 'esm',
    platform: 'node',
    jsx: 'automatic',
    write: false,
    logLevel: 'silent',
    plugins: [
      {
        name: 'fakes',
        setup(b) {
          b.onResolve({ filter: /^(react|react\/jsx-runtime)$/ }, a => ({ path: alias[a.path] as string }))
        }
      }
    ]
  })
  const dir = mkdtempSync(join(tmpdir(), 'mc-md-'))
  const file = join(dir, 'markdown.mjs')
  writeFileSync(file, out.outputFiles[0]?.text ?? '')
  try {
    return (await import(pathToFileURL(file).href)) as Mod
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Serializes the element tree; throws on anything the allow-list does not cover. */
function html(node: unknown): string {
  if (node === null || node === undefined || node === false) return ''
  if (Array.isArray(node)) return node.map(html).join('')
  if (typeof node === 'string' || typeof node === 'number') return esc(String(node))
  const el = node as El
  const { children, ...rest } = el.props
  if (typeof el.type === 'symbol') return html(children)
  assert.equal(typeof el.type, 'string', 'only host elements')
  const tag = el.type as string
  assert.ok(ALLOWED.has(tag), `element <${tag}> is not allowed`)
  for (const k of Object.keys(rest)) {
    assert.notEqual(k, 'dangerouslySetInnerHTML')
    assert.ok(!/^on[A-Z]/.test(k), `event prop ${k}`)
  }
  const attrs = Object.entries(rest)
    .filter(([k, v]) => k !== 'style' && v !== undefined && v !== false)
    .map(([k, v]) => ` ${k}="${String(v)}"`)
    .join('')
  if (tag === 'br' || tag === 'hr' || tag === 'input') return `<${tag}${attrs}>`
  return `<${tag}${attrs}>${html(children)}</${tag}>`
}

const mod = await load()
const md = (text: string) => html(mod.renderMarkdown(text))

test('headings, emphasis, lists and links', () => {
  const out = md(
    '# Title\n\n## Sub\n\nSome **bold** and *it* and ~~gone~~.\n\n- a\n- b\n\n1. one\n2. two\n\n[site](https://example.com/x)'
  )
  assert.match(out, /<h1>Title<\/h1>/)
  assert.match(out, /<h2>Sub<\/h2>/)
  assert.match(out, /<strong>bold<\/strong>/)
  assert.match(out, /<em>it<\/em>/)
  assert.match(out, /<del>gone<\/del>/)
  assert.match(out, /<ul><li>a<\/li><li>b<\/li><\/ul>/)
  assert.match(out, /<ol><li>one<\/li><li>two<\/li><\/ol>/)
  assert.match(out, /<a href="https:\/\/example.com\/x" rel="noopener noreferrer" target="_blank">site<\/a>/)
})

test('task lists render disabled checkboxes', () => {
  const out = md('- [x] done\n- [ ] todo')
  assert.match(
    out,
    /<li data-mc-task=""><input checked="true" disabled="true" readOnly="true" type="checkbox">done<\/li>/
  )
  assert.match(out, /<input disabled="true" readOnly="true" type="checkbox">todo/)
})

test('tables render inside a scroll wrapper with alignment', () => {
  const out = md('| Name | Qty |\n|:-----|----:|\n| `a` | 1 |\n| b | 2 |')
  // A focusable region (reports-modal): a keyboard user can scroll a wide table.
  assert.match(
    out,
    /^<div aria-label="Table, scrolls sideways" data-mc-md-table="" role="region" tabIndex="0"><table><thead><tr><th>Name<\/th><th>Qty<\/th><\/tr><\/thead>/
  )
  assert.match(out, /<td><code>a<\/code><\/td><td>1<\/td>/)
  assert.match(out, /<tbody><tr>.*<\/tr><tr>.*<\/tr><\/tbody><\/table><\/div>$/)
})

test('fenced code keeps its text verbatim, inline code is code', () => {
  const out = md('Run `npm test` now.\n\n```sh\nnpm run <check> && echo "ok"\n  indented\n```')
  assert.match(out, /<code>npm test<\/code>/)
  assert.match(out, /<pre><code>npm run &lt;check&gt; &amp;&amp; echo "ok"\n {2}indented<\/code><\/pre>/)
})

test('blockquotes and rules', () => {
  const out = md('> quoted **text**\n\n---\n\nafter')
  assert.match(out, /<blockquote><p>quoted <strong>text<\/strong><\/p><\/blockquote>/)
  assert.match(out, /<hr>/)
})

test('raw HTML is shown as text, never as elements', () => {
  const out = md('<script>alert(1)</script>\n\nhi <img src=x onerror=alert(1)> <b>x</b>\n\n<div onclick="x()">y</div>')
  assert.ok(!out.includes('<script'))
  assert.ok(!out.includes('<img'))
  assert.ok(!out.includes('<div onclick'))
  assert.match(out, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/)
  assert.match(out, /&lt;b&gt;/)
})

test('only http, https and mailto link targets survive; images never load', () => {
  assert.equal(mod.safeHref('https://a.b/c'), 'https://a.b/c')
  assert.equal(mod.safeHref(' HTTP://a.b'), 'HTTP://a.b')
  assert.equal(mod.safeHref('mailto:a@b.c'), 'mailto:a@b.c')
  for (const bad of [
    'javascript:alert(1)',
    'JaVaScRiPt:1',
    'data:text/html,x',
    'vbscript:x',
    '//evil.test',
    '/rel',
    '#frag',
    'file:///etc/passwd'
  ])
    assert.equal(mod.safeHref(bad), null, bad)
  const out = md('[x](javascript:alert(1)) ![pic](https://img.test/a.png) ![p2](data:image/png;base64,AAA)')
  assert.ok(!out.includes('javascript:'))
  assert.ok(!out.includes('<img'))
  assert.ok(!out.includes('data:image'))
  assert.match(out, /<a href="https:\/\/img.test\/a.png"[^>]*>pic<\/a>/)
  assert.match(out, /^<p>x /)
})

test('plain text without markdown stays one paragraph; empty input renders nothing', () => {
  assert.equal(md('just a line'), '<p>just a line</p>')
  assert.equal(md(''), '')
})
