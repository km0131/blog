import sanitizeHtml from 'sanitize-html'

// Markdown bodies are user-submitted and rendered for every visitor, and marked()
// passes raw HTML straight through by default, so output must be sanitized before
// it is ever inserted into a page.
const options: sanitizeHtml.IOptions = {
  allowedTags: [
    'p', 'br', 'hr',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'strong', 'em', 'b', 'i', 'u', 's', 'del', 'code', 'pre',
    'ul', 'ol', 'li',
    'blockquote',
    'a', 'img', 'video', 'source',
    'table', 'thead', 'tbody', 'tr', 'th', 'td',
  ],
  allowedAttributes: {
    a: ['href', 'target', 'rel'],
    img: ['src', 'alt', 'width', 'height'],
    video: ['controls', 'width', 'height', 'preload', 'poster', 'class'],
    source: ['src', 'type'],
  },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowProtocolRelative: false,
}

export function sanitizePostHtml(html: string) {
  return sanitizeHtml(html, options)
}
