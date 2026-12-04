// Report bodies render GitHub-flavored markdown (render-report-markdown). The text is agent-generated, so it is
// treated as untrusted: marked only tokenizes it, and the tokens become React elements. There is no
// dangerouslySetInnerHTML anywhere, so raw HTML (block or inline) shows as literal text and cannot inject markup
// or script. Single newlines become line breaks (agent text is written as chat lines). Link targets are limited to http(s) and mailto; images never load (they render as a link to the
// source), so a report cannot trigger a network request on open.
import { marked, type Token, type Tokens } from 'marked'
import { Fragment, type ReactNode } from 'react'
import { MD_ATTR } from './page-style.tsx'

const SAFE_URL = /^(https?:|mailto:)/i

/** Returns the href when it is a safe absolute URL, else null (relative, javascript:, data:, vbscript:, ...). */
export function safeHref(raw: string): string | null {
  const href = raw.trim()
  return SAFE_URL.test(href) ? href : null
}

function inline(tokens: Token[] | undefined, key: string): ReactNode[] {
  return (tokens ?? []).map((t, i) => inlineOne(t, `${key}.${i}`))
}

function inlineOne(t: Token, key: string): ReactNode {
  switch (t.type) {
    case 'text': {
      const x = t as Tokens.Text
      return x.tokens !== undefined && x.tokens.length > 0 ? (
        <Fragment key={key}>{inline(x.tokens, key)}</Fragment>
      ) : (
        <Fragment key={key}>{x.text}</Fragment>
      )
    }
    case 'escape':
      return <Fragment key={key}>{(t as Tokens.Escape).text}</Fragment>
    case 'strong':
      return <strong key={key}>{inline((t as Tokens.Strong).tokens, key)}</strong>
    case 'em':
      return <em key={key}>{inline((t as Tokens.Em).tokens, key)}</em>
    case 'del':
      return <del key={key}>{inline((t as Tokens.Del).tokens, key)}</del>
    case 'codespan':
      return <code key={key}>{(t as Tokens.Codespan).text}</code>
    case 'br':
      return <br key={key} />
    case 'link': {
      const l = t as Tokens.Link
      const href = safeHref(l.href)
      const kids = inline(l.tokens, key)
      return href === null ? (
        <Fragment key={key}>{kids}</Fragment>
      ) : (
        <a href={href} key={key} rel="noopener noreferrer" target="_blank" title={l.title ?? undefined}>
          {kids}
        </a>
      )
    }
    case 'image': {
      const im = t as Tokens.Image
      const href = safeHref(im.href)
      const label = im.text !== '' ? im.text : im.href
      return href === null ? (
        <Fragment key={key}>{label}</Fragment>
      ) : (
        <a href={href} key={key} rel="noopener noreferrer" target="_blank">
          {label}
        </a>
      )
    }
    // Raw HTML and anything unknown: literal text, never markup.
    default:
      return <Fragment key={key}>{(t as { raw?: string }).raw ?? ''}</Fragment>
  }
}

function bareText(x: Tokens.Text): Token[] {
  return x.tokens ?? [{ type: 'text', raw: x.text, text: x.text } as Token]
}

function listItem(item: Tokens.ListItem, key: string): ReactNode {
  const parts = item.tokens.filter(t => t.type !== 'checkbox')
  return (
    <li data-mc-task={item.task ? '' : undefined} key={key}>
      {item.task ? <input checked={item.checked === true} disabled readOnly type="checkbox" /> : null}
      {blocks(parts, key, true)}
    </li>
  )
}

function tableCell(c: Tokens.TableCell, key: string, head: boolean): ReactNode {
  const style = c.align ? { textAlign: c.align } : undefined
  return head ? (
    <th key={key} style={style}>
      {inline(c.tokens, key)}
    </th>
  ) : (
    <td key={key} style={style}>
      {inline(c.tokens, key)}
    </td>
  )
}

function blocks(tokens: Token[], key: string, tight = false): ReactNode[] {
  const out: ReactNode[] = []
  tokens.forEach((t, i) => {
    const k = `${key}.${i}`
    switch (t.type) {
      case 'space':
        return
      case 'heading': {
        const h = t as Tokens.Heading
        const Tag = `h${Math.min(Math.max(h.depth, 1), 6)}` as 'h1'
        out.push(<Tag key={k}>{inline(h.tokens, k)}</Tag>)
        return
      }
      case 'paragraph':
        out.push(<p key={k}>{inline((t as Tokens.Paragraph).tokens, k)}</p>)
        return
      case 'text': {
        // Tight list items carry bare text tokens: inline, not a paragraph.
        const kids = inline(bareText(t as Tokens.Text), k)
        out.push(tight ? <Fragment key={k}>{kids}</Fragment> : <p key={k}>{kids}</p>)
        return
      }
      case 'code':
        out.push(
          <pre key={k}>
            <code>{(t as Tokens.Code).text}</code>
          </pre>
        )
        return
      case 'blockquote':
        out.push(<blockquote key={k}>{blocks((t as Tokens.Blockquote).tokens, k)}</blockquote>)
        return
      case 'hr':
        out.push(<hr key={k} />)
        return
      case 'list': {
        const l = t as Tokens.List
        const items = l.items.map((it, j) => listItem(it, `${k}.${j}`))
        out.push(
          l.ordered ? (
            <ol key={k} start={typeof l.start === 'number' && l.start !== 1 ? l.start : undefined}>
              {items}
            </ol>
          ) : (
            <ul key={k}>{items}</ul>
          )
        )
        return
      }
      case 'table': {
        const tb = t as Tokens.Table
        out.push(
          // The wrapper scrolls sideways, so a wide table never widens the page.
          // It is a focusable region, so a keyboard user can scroll it (reports-modal accessibility).
          // biome-ignore lint/a11y/useSemanticElements: a scrollable region around a <table>; <section> is not a Tab stop.
          // biome-ignore lint/a11y/noNoninteractiveTabindex: a keyboard user must be able to scroll a wide table.
          <div aria-label="Table, scrolls sideways" data-mc-md-table="" key={k} role="region" tabIndex={0}>
            <table>
              <thead>
                <tr>{tb.header.map((c, j) => tableCell(c, `${k}.h${j}`, true))}</tr>
              </thead>
              <tbody>
                {tb.rows.map((r, ri) => (
                  <tr key={`${k}.r${ri}`}>{r.map((c, j) => tableCell(c, `${k}.r${ri}.${j}`, false))}</tr>
                ))}
              </tbody>
            </table>
          </div>
        )
        return
      }
      // Block HTML and unknown blocks: literal text.
      default:
        out.push(
          <p key={k} style={{ whiteSpace: 'pre-wrap' }}>
            {(t as { raw?: string }).raw ?? ''}
          </p>
        )
    }
  })
  return out
}

/** Markdown text to a React tree. Never throws: a lexer failure falls back to the plain text. */
export function renderMarkdown(text: string): ReactNode[] {
  try {
    return blocks(marked.lexer(text, { gfm: true, breaks: true }), 'md')
  } catch {
    return [
      <p key="md-plain" style={{ whiteSpace: 'pre-wrap' }}>
        {text}
      </p>
    ]
  }
}

export function Markdown(props: { text: string }) {
  return <div {...{ [MD_ATTR]: '' }}>{renderMarkdown(props.text)}</div>
}
