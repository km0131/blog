import { describe, test, expect } from 'bun:test'
import {
  escapeHtml,
  makeImagesClickable,
  extractFirstImage,
  removeFirstImageFromHtml,
  looksLikeImage,
  looksLikeVideo,
  isVideoUrl,
  convertVideoTags,
  stripMarkdown,
} from './html'

describe('escapeHtml', () => {
  test('escapes the five HTML-significant characters', () => {
    expect(escapeHtml(`<script>alert("x")&'y'</script>`)).toBe(
      '&lt;script&gt;alert(&quot;x&quot;)&amp;&#39;y&#39;&lt;/script&gt;'
    )
  })

  test('returns an empty string for falsy input', () => {
    expect(escapeHtml(null)).toBe('')
    expect(escapeHtml(undefined)).toBe('')
    expect(escapeHtml('')).toBe('')
  })

  test('stringifies non-string input', () => {
    expect(escapeHtml(42)).toBe('42')
  })
})

describe('makeImagesClickable', () => {
  test('wraps an <img> in a target=_blank anchor and sets width', () => {
    const out = makeImagesClickable('<img src="/uploads/a.jpg" alt="a">')
    expect(out).toBe(
      '<a href="/uploads/a.jpg" target="_blank" rel="noopener noreferrer"><img src="/uploads/a.jpg" alt="a" width="300"></a>'
    )
  })

  test('leaves text without images untouched', () => {
    expect(makeImagesClickable('<p>hello</p>')).toBe('<p>hello</p>')
  })
})

describe('extractFirstImage', () => {
  test('extracts the URL from the first markdown image', () => {
    expect(extractFirstImage('intro\n\n![alt](/uploads/first.jpg)\n\n![alt2](/uploads/second.jpg)')).toBe(
      '/uploads/first.jpg'
    )
  })

  test('returns an empty string when there is no image', () => {
    expect(extractFirstImage('just text')).toBe('')
    expect(extractFirstImage('')).toBe('')
  })

  test('skips a leading video and returns the first actual image', () => {
    expect(extractFirstImage('![clip](/uploads/a.mp4)\n\n![photo](/uploads/b.jpg)')).toBe('/uploads/b.jpg')
  })

  test('returns an empty string when only videos are present', () => {
    expect(extractFirstImage('![clip](/uploads/a.mp4)')).toBe('')
  })
})

describe('removeFirstImageFromHtml', () => {
  test('removes a linked image matching the target URL', () => {
    const html = '<p><a href="/x.jpg" target="_blank"><img src="/x.jpg" width="300"></a></p><p>rest</p>'
    expect(removeFirstImageFromHtml(html, '/x.jpg')).toBe('<p></p><p>rest</p>')
  })

  test('removes a bare <img> matching the target URL', () => {
    const html = '<p><img src="/x.jpg"></p><p>rest</p>'
    expect(removeFirstImageFromHtml(html, '/x.jpg')).toBe('<p></p><p>rest</p>')
  })

  test('is a no-op when the URL is empty', () => {
    const html = '<p><img src="/x.jpg"></p>'
    expect(removeFirstImageFromHtml(html, '')).toBe(html)
  })

  test('treats regex-special characters in the URL literally', () => {
    const html = '<p><img src="/a(1).jpg"></p>'
    expect(removeFirstImageFromHtml(html, '/a(1).jpg')).toBe('<p></p>')
  })
})

describe('looksLikeImage', () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0])
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0, 0])
  const gif = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61])
  const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])

  test('accepts bytes whose magic number matches the declared mime type', () => {
    expect(looksLikeImage(png, 'image/png')).toBe(true)
    expect(looksLikeImage(jpeg, 'image/jpeg')).toBe(true)
    expect(looksLikeImage(gif, 'image/gif')).toBe(true)
    expect(looksLikeImage(webp, 'image/webp')).toBe(true)
  })

  test('rejects bytes that do not match the declared mime type', () => {
    expect(looksLikeImage(png, 'image/jpeg')).toBe(false)
    expect(looksLikeImage(new TextEncoder().encode('<script>evil</script>'), 'image/png')).toBe(false)
  })

  test('rejects an unsupported mime type even with valid-looking bytes', () => {
    expect(looksLikeImage(png, 'image/svg+xml')).toBe(false)
  })
})

describe('looksLikeVideo', () => {
  // 4-byte size field + 'ftyp' box type, as used by MP4/QuickTime containers.
  const mp4 = new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0, 0])
  const webm = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0])

  test('accepts bytes whose magic number matches the declared mime type', () => {
    expect(looksLikeVideo(mp4, 'video/mp4')).toBe(true)
    expect(looksLikeVideo(mp4, 'video/quicktime')).toBe(true)
    expect(looksLikeVideo(webm, 'video/webm')).toBe(true)
  })

  test('rejects bytes that do not match the declared mime type', () => {
    expect(looksLikeVideo(webm, 'video/mp4')).toBe(false)
    expect(looksLikeVideo(mp4, 'video/webm')).toBe(false)
  })

  test('rejects a mislabeled image', () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    expect(looksLikeVideo(png, 'video/mp4')).toBe(false)
  })

  test('rejects an unsupported mime type', () => {
    expect(looksLikeVideo(mp4, 'video/ogg')).toBe(false)
  })
})

describe('isVideoUrl', () => {
  test('recognizes known video extensions case-insensitively', () => {
    expect(isVideoUrl('/uploads/a.mp4')).toBe(true)
    expect(isVideoUrl('/uploads/a.WEBM')).toBe(true)
    expect(isVideoUrl('/uploads/a.mov')).toBe(true)
  })

  test('does not treat images as videos', () => {
    expect(isVideoUrl('/uploads/a.jpg')).toBe(false)
    expect(isVideoUrl('')).toBe(false)
  })

  test('ignores query strings and fragments when checking the extension', () => {
    expect(isVideoUrl('/uploads/a.mp4?x=1')).toBe(true)
    expect(isVideoUrl('/uploads/a.jpg?ext=.mp4')).toBe(false)
  })
})

describe('convertVideoTags', () => {
  test('turns an <img> pointing at a video file into a <video> element', () => {
    const out = convertVideoTags('<img src="/uploads/a.mp4" alt="clip">')
    expect(out).toBe(
      '<video controls preload="metadata" class="post-video"><source src="/uploads/a.mp4" type="video/mp4"></video>'
    )
  })

  test('leaves ordinary image tags untouched', () => {
    const html = '<img src="/uploads/a.jpg" alt="photo">'
    expect(convertVideoTags(html)).toBe(html)
  })

  test('only converts the video among mixed image/video content', () => {
    const out = convertVideoTags('<img src="/a.jpg"><img src="/b.webm">')
    expect(out).toContain('<img src="/a.jpg">')
    expect(out).toContain('type="video/webm"')
  })
})

describe('stripMarkdown', () => {
  test('strips markdown syntax and HTML tags down to plain text', () => {
    const input = '# Title\n\n**bold** and _em_ with [a link](https://example.com) and `code`'
    expect(stripMarkdown(input)).toBe('Title bold and em with a link and code')
  })

  test('drops markdown image syntax entirely', () => {
    expect(stripMarkdown('before ![alt](/x.jpg) after')).toBe('before after')
  })

  test('returns an empty string for falsy input', () => {
    expect(stripMarkdown('')).toBe('')
  })
})
