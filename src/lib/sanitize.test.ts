import { describe, test, expect } from 'bun:test'
import { sanitizePostHtml } from './sanitize'

describe('sanitizePostHtml', () => {
  test('strips <script> tags and their content entirely', () => {
    const out = sanitizePostHtml('<p>hello</p><script>alert(1)</script>')
    expect(out).not.toContain('script')
    expect(out).not.toContain('alert')
    expect(out).toContain('<p>hello</p>')
  })

  test('strips inline event-handler attributes', () => {
    const out = sanitizePostHtml('<img src="/x.jpg" onerror="alert(1)">')
    expect(out).not.toContain('onerror')
    expect(out).not.toContain('alert')
  })

  test('strips javascript: URLs from links', () => {
    const out = sanitizePostHtml('<a href="javascript:alert(1)">click</a>')
    expect(out).not.toContain('javascript:')
  })

  test('keeps ordinary formatting and image/link markup intact', () => {
    const out = sanitizePostHtml(
      '<p><strong>bold</strong> <a href="https://example.com">link</a></p><img src="/uploads/a.jpg" alt="a">'
    )
    expect(out).toContain('<strong>bold</strong>')
    expect(out).toContain('<a href="https://example.com">link</a>')
    expect(out).toContain('<img src="/uploads/a.jpg" alt="a"')
  })

  test('drops disallowed tags like <style> and <iframe>', () => {
    const out = sanitizePostHtml('<style>body{display:none}</style><iframe src="https://evil.example"></iframe>')
    expect(out).not.toContain('<style')
    expect(out).not.toContain('<iframe')
  })

  test('keeps a <video>/<source> element with its normal attributes intact', () => {
    const out = sanitizePostHtml(
      '<video controls preload="metadata" class="post-video"><source src="/uploads/a.mp4" type="video/mp4"></video>'
    )
    expect(out).toContain('<video controls preload="metadata" class="post-video">')
    expect(out).toContain('<source src="/uploads/a.mp4" type="video/mp4">')
  })

  test('strips dangerous attributes/URLs from a <video> element', () => {
    const out = sanitizePostHtml('<video onerror="alert(1)"><source src="javascript:alert(1)"></video>')
    expect(out).not.toContain('onerror')
    expect(out).not.toContain('javascript:')
  })
})
