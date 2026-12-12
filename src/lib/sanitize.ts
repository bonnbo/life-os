/**
 * Allow-list HTML sanitizer for notebook pages. Everything not listed is
 * unwrapped (text kept) or dropped (script/style/iframe…); every attribute is removed.
 */
const ALLOWED = new Set(['P', 'BR', 'H1', 'H2', 'H3', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'UL', 'OL', 'LI', 'HR', 'BLOCKQUOTE', 'DIV', 'MARK'])
const DROP = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'TEMPLATE', 'NOSCRIPT', 'SVG', 'MATH', 'LINK', 'META', 'IMG', 'VIDEO', 'AUDIO', 'FORM', 'INPUT', 'BUTTON', 'TEXTAREA', 'SELECT'])

function clean(node: Node, doc: Document): Node[] {
  if (node.nodeType === Node.TEXT_NODE) return [doc.createTextNode(node.textContent ?? '')]
  if (node.nodeType !== Node.ELEMENT_NODE) return []
  const el = node as Element
  const tag = el.tagName.toUpperCase()
  if (DROP.has(tag)) return []
  const children = [...el.childNodes].flatMap((c) => clean(c, doc))
  if (!ALLOWED.has(tag)) return children
  const out = doc.createElement(tag.toLowerCase())
  for (const c of children) out.appendChild(c)
  return [out]
}

export function sanitizeHtml(html: string): string {
  if (!html) return ''
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html')
  const wrap = doc.createElement('div')
  for (const c of [...doc.body.childNodes].flatMap((n) => clean(n, doc))) wrap.appendChild(c)
  return wrap.innerHTML
}

/** Plain-text preview of page HTML. */
export function htmlToText(html: string): string {
  if (!html) return ''
  const doc = new DOMParser().parseFromString(`<body>${html.replace(/<(br|\/p|\/div|\/h[1-3]|\/li)>/gi, '$& ')}</body>`, 'text/html')
  return (doc.body.textContent ?? '').replace(/\s+/g, ' ').trim()
}
