export function escapeHtml(s: any) {
  if (!s) return ''
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function escapeRegExp(text: string) {
  return String(text || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function makeImagesClickable(html: string) {
  // add width attribute to images when rendering server-side previews
  return html.replace(/<img\s+([^>]*?)src="([^"]+)"([^>]*)>/g, '<a href="$2" target="_blank" rel="noopener noreferrer"><img $1src="$2"$3 width="300"></a>')
}

export function extractFirstImage(body: string) {
  if (!body) return ''
  for (const match of body.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)) {
    if (!isVideoUrl(match[1])) return match[1]
  }
  return ''
}

const VIDEO_MIME_BY_EXT: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
}

export function isVideoUrl(url: string): boolean {
  const clean = String(url || '').split(/[?#]/)[0].toLowerCase()
  return Object.keys(VIDEO_MIME_BY_EXT).some((ext) => clean.endsWith(ext))
}

// Post-processes marked()'s output: turns <img> tags whose src is an uploaded
// video (same `![label](url)` markdown syntax as photos) into a real <video>
// element, since marked always renders image syntax as <img> regardless of
// the file type behind the URL.
export function convertVideoTags(html: string): string {
  return html.replace(/<img\s+([^>]*?)src="([^"]+)"([^>]*)>/g, (match, _before, src) => {
    if (!isVideoUrl(src)) return match
    const cleanSrc = String(src).split(/[?#]/)[0].toLowerCase()
    const ext = Object.keys(VIDEO_MIME_BY_EXT).find((e) => cleanSrc.endsWith(e)) || ''
    const mime = VIDEO_MIME_BY_EXT[ext] || ''
    return `<video controls preload="metadata" class="post-video"><source src="${src}"${mime ? ` type="${mime}"` : ''}></video>`
  })
}

export function removeFirstImageFromHtml(html: string, imageUrl: string) {
  const target = String(imageUrl || '').trim()
  if (!target) return html

  const escaped = escapeRegExp(target)
  const patterns = [
    new RegExp(`<a\\b[^>]*href="${escaped}"[^>]*>\\s*<img\\b[^>]*src="${escaped}"[^>]*>\\s*</a>`, 'i'),
    new RegExp(`<a\\b[^>]*href="${escaped}"[^>]*>\\s*<img\\b[^>]*src="${escaped}"[^>]*>`, 'i'),
    new RegExp(`<img\\b[^>]*src="${escaped}"[^>]*>`, 'i'),
  ]

  let result = html
  for (const pattern of patterns) {
    if (pattern.test(result)) {
      result = result.replace(pattern, '')
      break
    }
  }

  return result.trim()
}

export function looksLikeImage(bytes: Uint8Array, mimeType: string) {
  const isPng = bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a

  const isJpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff

  const isGif = bytes.length >= 6 &&
    bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38 &&
    (bytes[4] === 0x39 || bytes[4] === 0x37) && bytes[5] === 0x61

  const isWebp =
    bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50

  if (mimeType === 'image/png') return isPng
  if (mimeType === 'image/jpeg') return isJpeg
  if (mimeType === 'image/gif') return isGif
  if (mimeType === 'image/webp') return isWebp
  return false
}

export function looksLikeVideo(bytes: Uint8Array, mimeType: string) {
  // ISO base media container (MP4 and QuickTime/.mov both use it): a 4-byte
  // size field followed by the 'ftyp' box type.
  const isIsoBaseMedia = bytes.length >= 8 &&
    bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70

  const isWebm = bytes.length >= 4 &&
    bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3

  if (mimeType === 'video/mp4' || mimeType === 'video/quicktime') return isIsoBaseMedia
  if (mimeType === 'video/webm') return isWebm
  return false
}

export function stripMarkdown(text: string) {
  return String(text || '')
    .replace(/<img\b[^>]*>/gi, ' ')
    .replace(/<\/?(?:h[1-6]|p|div|span|br|hr|figure|figcaption|section|article|header|footer|a|strong|em|b|i|u|ul|ol|li|blockquote|code|pre|table|thead|tbody|tr|td|th)[^>]*>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/!\[[^\]]*\]\(([^)]+)\)/g, '')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/[>*_~#-]/g, ' ')
    .replace(/\r?\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}
