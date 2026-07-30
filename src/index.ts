import { Hono } from 'hono'
import { serveStatic } from 'hono/bun' // これを追加
import { marked } from 'marked'
import path from 'path'
import fs from 'fs'
import { renderPostsList } from './views/postsList'
import { renderPostEditor } from './views/postEditor'
import { renderNoticeEditor } from './views/noticeEditor'
import { renderLoginPage } from './views/login'
import { renderCreateAccountPage } from './views/createAccount'
import { layout } from './views/layout'
import { listPosts, getPost, getNotice, upsertNotice, createPost, updatePost, createUpload, getUserByUsername, createUser, sql } from './lib/db'
import { sanitizePostHtml } from './lib/sanitize'
import { escapeHtml, makeImagesClickable, extractFirstImage, removeFirstImageFromHtml, looksLikeImage, looksLikeVideo, convertVideoTags } from './lib/html'
import {
  requireAuthPage,
  requireAuthApi,
  requireParentRole,
  getCurrentUser,
  hashPassword,
  verifyPasswordHash,
  createToken,
  setAuthCookie,
  clearAuthCookie,
} from './lib/auth'

const app = new Hono()

// Keep the editor module available at the legacy path used by the page.
app.get('/editor.js', async (c) => {
  const explicit = path.resolve('public', 'editor.js')
  if (!fs.existsSync(explicit)) {
    return c.text('editor bundle not found', 404)
  }

  const file = Bun.file(explicit)
  return c.body(file as any, 200, {
    'Content-Type': 'application/javascript',
    'Cache-Control': 'no-cache',
  })
})

// Also keep the newer bundle alias working for any existing links.
app.get('/editor-bundle.js', async (c) => {
  return c.redirect('/editor.js')
})

app.get('/favicon/*', async (c) => {
  const reqPath = decodeURIComponent(c.req.path.replace(/^\/favicon\//, ''))
  if (!reqPath || reqPath.includes('..') || reqPath.includes('\\')) {
    return c.text('Invalid path', 400)
  }

  const abs = path.join(process.cwd(), 'public', 'favicon', reqPath)
  if (!fs.existsSync(abs)) {
    return c.text('Not found', 404)
  }

  const file = Bun.file(abs)
  const contentType = reqPath.endsWith('.png')
    ? 'image/png'
    : reqPath.endsWith('.ico')
      ? 'image/x-icon'
      : 'application/octet-stream'

  return c.body(file as any, 200, {
    'Content-Type': contentType,
    'Cache-Control': 'public, max-age=31536000, immutable',
  })
})

// ルートにアクセスがあった場合は投稿一覧を表示する
app.get('/', async (c) => {
  try {
    const posts = await listPosts()
    const notice = await getNotice()
    const currentUser = await getCurrentUser(c)
    return c.html(renderPostsList(posts, notice, currentUser))
  } catch (err) {
    return c.text('Failed to load posts: ' + String(err), 500)
  }
})

// API: health
app.get('/api/health', (c) => c.text('ok'))

const IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
const VIDEO_MIME_TYPES = new Set(['video/mp4', 'video/webm', 'video/quicktime'])
const MAX_IMAGE_BYTES = 20 * 1024 * 1024
const MAX_VIDEO_BYTES = 300 * 1024 * 1024

app.post('/api/uploads', requireAuthApi, async (c) => {
  try {
    const contentType = c.req.header('content-type') || ''
    if (!contentType.includes('multipart/form-data')) {
      return c.json({ ok: false, error: 'multipart/form-data is required' }, 400)
    }

    const form = await c.req.formData()
    const file = form.get('file')
    if (!(file instanceof File)) {
      return c.json({ ok: false, error: 'file is required' }, 400)
    }

    const isImage = IMAGE_MIME_TYPES.has(file.type)
    const isVideo = VIDEO_MIME_TYPES.has(file.type)
    if (!isImage && !isVideo) {
      return c.json({ ok: false, error: 'unsupported file type (photos: jpg/png/webp/gif, video: mp4/webm/mov)' }, 400)
    }

    const maxBytes = isVideo ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES
    if (file.size > maxBytes) {
      return c.json({ ok: false, error: `file too large (max ${maxBytes / (1024 * 1024)}MB)` }, 400)
    }

    // Only read a small header slice for the magic-byte check — videos can be
    // hundreds of MB, and buffering the whole thing here would be wasteful on
    // a low-spec server. The actual write below streams the File directly.
    const headerBytes = new Uint8Array(await file.slice(0, 32).arrayBuffer())
    const looksValid = isVideo ? looksLikeVideo(headerBytes, file.type) : looksLikeImage(headerBytes, file.type)
    if (!looksValid) {
      return c.json({ ok: false, error: `file content is not a valid ${isVideo ? 'video' : 'image'}` }, 400)
    }

    const uploadsDir = path.join(process.cwd(), 'public', 'uploads')
    if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true })

    const safeName = (file.name || 'upload')
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .replace(/^_+/, '')
    const ext = path.extname(safeName) || '.bin'
    const base = path.basename(safeName, ext) || 'upload'
    const finalName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${base}${ext}`
    const outputPath = path.join(uploadsDir, finalName)
    const urlPath = `/uploads/${finalName}`

    // Pass the File (Blob) straight through instead of materializing a
    // Uint8Array copy of the whole thing in JS.
    await Bun.write(outputPath, file)

    const saved = await createUpload({
      original_name: file.name || 'upload',
      stored_name: finalName,
      url_path: urlPath,
      mime_type: file.type,
      size_bytes: file.size,
    })

    return c.json({ ok: true, id: saved.lastInsertRowid, url: urlPath })
  } catch (err) {
    return c.json({ ok: false, error: String(err) }, 500)
  }
})

app.get('/uploads/*', async (c) => {
  const reqPath = decodeURIComponent(c.req.path.replace(/^\/uploads\//, ''))
  if (!reqPath || reqPath.includes('..') || reqPath.includes('\\')) {
    return c.text('Invalid path', 400)
  }

  const abs = path.join(process.cwd(), 'public', 'uploads', reqPath)
  if (!fs.existsSync(abs)) {
    return c.text('Not found', 404)
  }

  const file = Bun.file(abs)
  const contentType = file.type || 'application/octet-stream'
  const totalSize = file.size

  // Video needs Range support for seeking/scrubbing — without it the browser
  // has to re-download from the start every time, wasteful on a low-spec
  // server's bandwidth. Photos don't need this, but serving them through the
  // same 206-capable path is harmless.
  const rangeHeader = c.req.header('range')
  const rangeMatch = rangeHeader?.match(/^bytes=(\d*)-(\d*)$/)
  if (rangeMatch && (rangeMatch[1] !== '' || rangeMatch[2] !== '')) {
    const start = rangeMatch[1] !== '' ? Number(rangeMatch[1]) : 0
    const end = rangeMatch[2] !== '' ? Number(rangeMatch[2]) : totalSize - 1

    if (Number.isFinite(start) && Number.isFinite(end) && start >= 0 && start <= end && end < totalSize) {
      const chunk = file.slice(start, end + 1)
      return c.body(chunk as any, 206, {
        'Content-Type': contentType,
        'Content-Range': `bytes ${start}-${end}/${totalSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': String(end - start + 1),
        'Cache-Control': 'public, max-age=31536000, immutable',
      })
    }

    return c.body(null, 416, {
      'Content-Range': `bytes */${totalSize}`,
    })
  }

  return c.body(file as any, 200, {
    'Content-Type': contentType,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'public, max-age=31536000, immutable',
  })
})

app.get('/posts', async (c) => {
  try {
    const posts = await listPosts()
    const notice = await getNotice()
    const currentUser = await getCurrentUser(c)
    return c.html(renderPostsList(posts, notice, currentUser))
  } catch (err) {
    return c.text('Failed to load posts: ' + String(err), 500)
  }
})

app.get('/notice/edit', requireAuthPage, async (c) => {
  try {
    const notice = await getNotice()
    return c.html(renderNoticeEditor(notice, c.get('user')))
  } catch (err) {
    return c.text('Failed to load notice: ' + String(err), 500)
  }
})

app.get('/posts/new', requireAuthPage, async (c) => {
  return c.html(await renderPostEditor(null, c.get('user')))
})

app.get('/posts/:id/edit', requireAuthPage, async (c) => {
  const id = Number(c.req.param('id'))
  try {
    const post = await getPost(id)
    if (!post) return c.text('Not found', 404)
    return c.html(await renderPostEditor(post, c.get('user')))
  } catch (err) {
    return c.text('Failed to load post: ' + String(err), 500)
  }
})

app.get('/posts/:id', async (c) => {
  const id = Number(c.req.param('id'))
  try {
    const post = await getPost(id)
    if (!post) return c.text('Not found', 404)
    const currentUser = await getCurrentUser(c)
    const featuredImage = String(post.cover_image_url || '').trim() || extractFirstImage(post.body_markdown || '')
    const html = removeFirstImageFromHtml(
      makeImagesClickable(sanitizePostHtml(convertVideoTags(await marked(post.body_markdown)))),
      featuredImage
    )
    const createdAt = post.created_at ? new Date(post.created_at) : null
    const metaDate = createdAt && !isNaN(createdAt.getTime())
      ? createdAt.toLocaleDateString('ja-JP', { year: 'numeric', month: '2-digit', day: '2-digit' })
      : ''
    const content = `
      <article class="article-container paper-frame py-12 px-5 md:px-8">
        <h1 class="text-3xl md:text-4xl font-bold leading-tight mb-6">${escapeHtml(post.title)}</h1>
        <div class="meta-info flex items-center justify-between gap-4 flex-wrap">
          <span>${metaDate || 'Created post'}</span>
          <div class="flex items-center gap-2">
            ${currentUser ? `<a href="/posts/${post.id}/edit" class="btn-soft font-bold">編集する</a>` : ''}
            <a href="/posts" class="btn-soft font-bold">一覧に戻る</a>
          </div>
        </div>
        ${featuredImage ? `
          <img src="${escapeHtml(featuredImage)}" alt="${escapeHtml(post.title)}" class="post-image">
        ` : ''}
        <div class="content-prose content-body text-left">
          ${html}
        </div>
      </article>
      <div class="mt-6 text-center">
        <a href="/posts" class="text-sm opacity-60 hover:opacity-100 transition">一覧に戻る</a>
      </div>
    `
    return c.html(layout(escapeHtml(post.title) + ' - ワンちゃんブログ', content, currentUser))
  } catch (err) {
    return c.text('Failed to load post: ' + String(err), 500)
  }
})

app.post('/api/posts', requireAuthApi, async (c) => {
  try {
    const body = await c.req.json()
    const id = Number(body.id || 0)
    const title = String(body.title || 'untitled')
    const md = String(body.body_markdown || '')
    const coverImageUrl = String(body.cover_image_url || '')

    let coverImageId: number | null = null
    if (coverImageUrl) {
      let lookup = coverImageUrl
      try {
        if (/^https?:\/\//i.test(lookup)) {
          const nu = new URL(lookup)
          lookup = nu.pathname
        }
      } catch (e) {}

      const rows = await sql`
        SELECT id
        FROM uploads
        WHERE url_path = ${lookup}
        ORDER BY created_at ASC
        LIMIT 1
      `
      if (rows[0]) coverImageId = rows[0].id
    }

    if (id > 0) {
      const res = await updatePost(id, { title, body_markdown: md, cover_image: coverImageId })
      return c.json({ ok: true, id, changes: res.changes })
    }

    const res = await createPost({ title, body_markdown: md, cover_image: coverImageId })
    return c.json({ ok: true, id: res.lastInsertRowid })
  } catch (err) {
    return c.json({ ok: false, error: String(err) })
  }
})

app.post('/api/notice', requireAuthApi, async (c) => {
  try {
    const body = await c.req.json()
    const title = String(body.title || 'お知らせ')
    const body_markdown = String(body.body_markdown || '')
    const res = await upsertNotice({ title, body_markdown })
    return c.json({ ok: true, id: res.id })
  } catch (err) {
    return c.json({ ok: false, error: String(err) }, 500)
  }
})

app.get('/login', async (c) => {
  const error = c.req.query('error') === '1'
  const next = c.req.query('next') || ''
  return c.html(renderLoginPage({ error, next }))
})

app.post('/login', async (c) => {
  try {
    const body = await c.req.parseBody()
    const username = String(body.username || '')
    const password = String(body.password || '')
    const next = String(body.next || '')

    const user = await getUserByUsername(username)
    const valid = user ? await verifyPasswordHash(password, user.password_hash) : false
    if (!user || !valid) {
      const nextParam = next ? `&next=${encodeURIComponent(next)}` : ''
      return c.redirect(`/login?error=1${nextParam}`)
    }

    const token = await createToken(
      { sub: user.id, username: user.username, role: user.role },
      process.env.JWT_SECRET || ''
    )
    setAuthCookie(c, token)
    return c.redirect(next && next.startsWith('/') ? next : '/posts')
  } catch (err) {
    return c.text('Failed to log in: ' + String(err), 500)
  }
})

app.post('/logout', async (c) => {
  clearAuthCookie(c)
  return c.redirect('/')
})

app.get('/account/new', requireAuthPage, requireParentRole, async (c) => {
  return c.html(renderCreateAccountPage(c.get('user')))
})

app.post('/api/account', requireAuthApi, requireParentRole, async (c) => {
  try {
    const body = await c.req.json()
    const username = String(body.username || '').trim()
    const password = String(body.password || '')
    const role = body.role === 'parent' ? 'parent' : 'member'

    if (!username || password.length < 8) {
      return c.json({ ok: false, error: 'username と8文字以上のpasswordが必要です' }, 400)
    }

    const existing = await getUserByUsername(username)
    if (existing) {
      return c.json({ ok: false, error: 'このユーザー名は既に使われています' }, 409)
    }

    const password_hash = await hashPassword(password)
    const res = await createUser({ username, password_hash, role })
    return c.json({ ok: true, id: res.lastInsertRowid })
  } catch (err) {
    return c.json({ ok: false, error: String(err) }, 500)
  }
})

// Registered after every specific route so dedicated handlers (e.g. /uploads/*
// with its Range support) always take priority; this only catches static
// files that have no route of their own.
app.use('/*', serveStatic({ root: './public' }))

const port = Number(process.env.PORT || 3000)
console.log(`Listening on http://0.0.0.0:${port}`)

if (typeof Bun !== 'undefined' && typeof Bun.serve === 'function') {
  Bun.serve({ port, fetch: app.fetch })
} else {
  // Node fallback (minimal)
  import('http').then(({ createServer }) => {
    const server = createServer((req, res) => {
      app.fetch(req).then((r: any) => {
        res.writeHead(r.status, Object.fromEntries(r.headers))
        r.arrayBuffer().then((buf: ArrayBuffer) => {
          res.end(Buffer.from(buf))
        })
      }).catch((err: any) => {
        res.statusCode = 500
        res.end(String(err))
      })
    })
    server.listen(port)
  })
}
