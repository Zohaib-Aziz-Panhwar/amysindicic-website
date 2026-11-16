/**
 * Turns a Word document (.docx) into a blog post in the editor's article
 * format (see blocks.js): title, cover photo, headings, paragraphs, bold,
 * italic, links, lists, quotes and photos.
 *
 * The conversion itself is mammoth.js (vendor/, BSD-2), loaded only the first
 * time someone imports, so the editor does not pay for it otherwise.
 */

let mammothReady = null
function loadMammoth() {
  if (window.mammoth) return Promise.resolve(window.mammoth)
  mammothReady ??= new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = new URL('vendor/mammoth.browser.min.js?v=1.8.0', import.meta.url).href
    s.onload = () => resolve(window.mammoth)
    s.onerror = () => { mammothReady = null; reject(new Error('The Word converter could not be loaded. Check the connection and try again.')) }
    document.head.append(s)
  })
  return mammothReady
}

// Word's own paragraph styles, mapped onto what the article supports.
const STYLE_MAP = [
  "p[style-name='Title'] => h1.doc-title:fresh",
  "p[style-name='Subtitle'] => h2:fresh",
  "p[style-name='Quote'] => blockquote:fresh",
  "p[style-name='Intense Quote'] => blockquote:fresh",
]

const SAFE_HREF = /^(https?:\/\/|mailto:|\/(?!\/))/i

/** Bold/italic markers hug the words; the spaces go outside them. */
function wrap(inner, mark) {
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(inner)
  return m[2] ? `${m[1]}${mark}${m[2]}${mark}${m[3]}` : inner
}

/** One element's text with **bold**, *italic* and [links](url) kept. */
function inline(node) {
  let out = ''
  for (const n of node.childNodes) {
    if (n.nodeType === 3) { out += n.nodeValue; continue }
    if (n.nodeType !== 1) continue
    const tag = n.tagName
    if (tag === 'IMG') continue
    if (tag === 'BR') { out += ' '; continue }
    const inner = inline(n)
    if (tag === 'STRONG' || tag === 'B') out += wrap(inner, '**')
    else if (tag === 'EM' || tag === 'I') out += wrap(inner, '*')
    else if (tag === 'A') {
      const href = (n.getAttribute('href') || '').trim()
      out += SAFE_HREF.test(href) && inner.trim() ? `[${inner.trim()}](${href.replace(/\s/g, '%20')})` : inner
    } else out += inner
  }
  return out
}

const tidy = (s) => s.replace(/\s+/g, ' ').replace(/\*\*\s*\*\*/g, '').trim()
const plain = (s) => s.replace(/\*\*|\*/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').trim()

/** Every list item, flattened: nested lists become plain items after their parent. */
function listItems(list) {
  const items = []
  for (const li of list.children) {
    if (li.tagName !== 'LI') continue
    const clone = li.cloneNode(true)
    clone.querySelectorAll('ul, ol').forEach((x) => x.remove())
    const t = tidy(inline(clone))
    if (t) items.push(t)
    for (const sub of li.querySelectorAll(':scope > ul, :scope > ol')) items.push(...listItems(sub))
  }
  return items
}

function cut(text, max) {
  if (text.length <= max) return text
  const s = text.slice(0, max)
  return s.slice(0, s.lastIndexOf(' ') > 60 ? s.lastIndexOf(' ') : max).replace(/[,;:.\s]+$/, '') + '…'
}

/**
 * @param {File} file  the .docx
 * @param {(blob: Blob, name: string) => Promise<string>} uploadPhoto  saves a
 *        photo and resolves to its site path ("/images/blog/x.jpg")
 * @param {string} baseName  stem for photo file names
 * @param {(msg: string) => void} progress
 */
export async function convertWord(file, { uploadPhoto, baseName, progress = () => {} }) {
  if (!/\.docx$/i.test(file.name)) {
    throw new Error(/\.doc$/i.test(file.name)
      ? 'This is an older .doc file. Open it in Word, choose File → Save As → Word Document (.docx), then import that.'
      : 'Choose a Word document (.docx).')
  }
  progress('Reading the Word file…')
  const mammoth = await loadMammoth()

  let n = 0
  let skipped = 0
  const convertImage = mammoth.images.imgElement(async (image) => {
    n += 1
    progress(`Uploading photo ${n}…`)
    try {
      const b64 = await image.read('base64')
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
      const blob = new Blob([bytes], { type: image.contentType })
      const src = await uploadPhoto(blob, `${baseName}-${n}`)
      return { src, alt: image.altText || '' }
    } catch {
      // Word drawings and charts (EMF/WMF) cannot be shown on the web.
      skipped += 1
      return { src: '' }
    }
  })

  const result = await mammoth.convertToHtml(
    { arrayBuffer: await file.arrayBuffer() },
    { styleMap: STYLE_MAP, convertImage },
  )

  const doc = new DOMParser().parseFromString(`<div>${result.value}</div>`, 'text/html').body.firstChild

  /* ---- title: Word's Title style, else a heading or short bold line at the top, else the file name */
  let title = ''
  const titleEl = doc.querySelector('h1.doc-title')
  const first = [...doc.children].find((c) => c.textContent.trim())
  if (titleEl) title = titleEl.textContent
  else if (first && /^H[1-3]$/.test(first.tagName)) title = first.textContent
  else if (first && first.tagName === 'P' && first.textContent.trim().length < 140
    && first.querySelector('strong') && first.querySelector('strong').textContent.trim() === first.textContent.trim()) {
    title = first.textContent
  }
  const titleNode = titleEl || (title ? first : null)
  if (titleNode) titleNode.remove()
  title = tidy(title) || file.name.replace(/\.docx$/i, '').replace(/[_-]+/g, ' ').trim()

  /* ---- body, in the editor's article format */
  const chunks = []
  const images = []   // { src, alt, index } in order, index = position in chunks
  let sawText = false
  const pushImage = (img) => {
    const src = img.getAttribute('src')
    if (!src) return
    const alt = (img.getAttribute('alt') || '').replace(/[\[\]\n]/g, ' ').trim()
    images.push({ src, alt, beforeText: !sawText, index: chunks.length })
    chunks.push(`![${alt}](${src})`)
  }

  for (const node of doc.children) {
    const tag = node.tagName
    if (/^H[1-6]$/.test(tag)) {
      const t = tidy(plain(inline(node)))
      if (t) { chunks.push(`## ${t}`); sawText = true }
    } else if (tag === 'UL' || tag === 'OL') {
      const items = listItems(node)
      if (items.length) {
        chunks.push(items.map((it, i) => (tag === 'UL' ? `- ${it}` : `${i + 1}. ${it}`)).join('\n'))
        sawText = true
      }
    } else if (tag === 'BLOCKQUOTE') {
      const t = tidy(inline(node))
      if (t) { chunks.push(`> ${t}`); sawText = true }
    } else if (tag === 'TABLE') {
      for (const row of node.querySelectorAll('tr')) {
        const t = [...row.children].map((c) => tidy(inline(c))).filter(Boolean).join(' — ')
        if (t) { chunks.push(t); sawText = true }
      }
    } else {
      node.querySelectorAll('img').forEach(pushImage)
      const t = tidy(inline(node))
      if (t) { chunks.push(t); sawText = true }
    }
  }

  /* ---- the first photo becomes the cover; dropped from the text if it opened the document */
  let cover = ''
  let coverAlt = ''
  if (images.length) {
    cover = images[0].src
    coverAlt = images[0].alt
    if (images[0].beforeText) chunks.splice(images[0].index, 1)
  }

  const firstPara = chunks.find((c) => !/^(## |> |- |!\[|\d+\. )/.test(c)) || ''
  return {
    title,
    text: chunks.join('\n\n'),
    excerpt: cut(plain(firstPara), 200),
    cover,
    coverAlt,
    photos: images.length,
    skipped,
  }
}
