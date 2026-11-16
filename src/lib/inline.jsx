/**
 * The little inline markup the editor allows inside article text:
 *
 *   **bold**   *italic*   [link text](https://example.com)
 *
 * Built as React elements, never as HTML, so nothing in a post can inject
 * markup. Links to this site become in-app links; others open in a new tab.
 */
import { Link } from 'react-router-dom'

const TOKEN = /\[([^\]]+)\]\(([^)\s]+)\)|\*\*(.+?)\*\*|\*(?=\S)(.+?)\*/g
const OWN_SITE = /^https?:\/\/(www\.)?amysindicic\.com(?=\/|$)/i

function linkTarget(href) {
  const own = href.replace(OWN_SITE, '') || '/'
  if (own.startsWith('/') && !own.startsWith('//')) return { internal: own }
  if (/^(https?:|mailto:)/i.test(href)) return { external: href }
  return null
}

export function renderInline(text = '', keyBase = 'i') {
  const out = []
  const re = new RegExp(TOKEN.source, 'g')
  let last = 0
  let m
  let k = 0
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index))
    const key = `${keyBase}-${k++}`
    if (m[1] !== undefined) {
      const target = linkTarget(m[2])
      const kids = renderInline(m[1], key)
      if (target?.internal) out.push(<Link key={key} to={target.internal}>{kids}</Link>)
      else if (target?.external) {
        out.push(<a key={key} href={target.external} target="_blank" rel="noopener noreferrer">{kids}</a>)
      } else out.push(m[1])
    } else if (m[3] !== undefined) {
      out.push(<strong key={key}>{renderInline(m[3], key)}</strong>)
    } else {
      out.push(<em key={key}>{renderInline(m[4], key)}</em>)
    }
    last = re.lastIndex
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

/** The same text with the markup removed, for word counts and summaries. */
export const stripInline = (text = '') =>
  text.replace(/\[([^\]]+)\]\([^)\s]+\)/g, '$1').replace(/\*\*|\*/g, '')
