import { describe, test, expect, afterAll } from 'bun:test'
import {
  sql,
  listPosts,
  getPost,
  createPost,
  updatePost,
  createUpload,
  getNotice,
  upsertNotice,
  getUserByUsername,
  createUser,
} from './db'

// These tests need a reachable Postgres with the schema from db_setup.ts
// (see docker-compose.yml's `test` service, which runs `bun run db:setup`
// first). When no DATABASE_URL is reachable — e.g. running `bun test`
// locally without a DB — this whole suite is skipped instead of failing.
let dbAvailable = true
try {
  await sql`SELECT 1`
} catch {
  dbAvailable = false
}

const createdPostIds: number[] = []
const createdUploadIds: number[] = []
const createdUserIds: number[] = []

describe.skipIf(!dbAvailable)('db (integration)', () => {
  afterAll(async () => {
    if (createdPostIds.length) {
      await sql`DELETE FROM posts WHERE id = ANY(${createdPostIds})`
    }
    if (createdUploadIds.length) {
      await sql`DELETE FROM uploads WHERE id = ANY(${createdUploadIds})`
    }
    if (createdUserIds.length) {
      await sql`DELETE FROM users WHERE id = ANY(${createdUserIds})`
    }
  })

  test('createPost + getPost round-trip', async () => {
    const res = await createPost({ title: '__test__ post', body_markdown: 'hello world' })
    expect(res.lastInsertRowid).toBeTruthy()
    createdPostIds.push(res.lastInsertRowid as number)

    const post = await getPost(res.lastInsertRowid as number)
    expect(post).not.toBeNull()
    expect(post.title).toBe('__test__ post')
    expect(post.body_markdown).toBe('hello world')
  })

  test('createPost resolves cover_image to a matching upload id from the markdown body', async () => {
    const upload = await createUpload({
      original_name: 'a.jpg',
      stored_name: 'a.jpg',
      url_path: '/uploads/__test__a.jpg',
      mime_type: 'image/jpeg',
      size_bytes: 123,
    })
    createdUploadIds.push(upload.lastInsertRowid as number)

    const res = await createPost({
      title: '__test__ post with image',
      body_markdown: '![alt](/uploads/__test__a.jpg)',
    })
    createdPostIds.push(res.lastInsertRowid as number)

    const post = await getPost(res.lastInsertRowid as number)
    expect(String(post.cover_image)).toBe(String(upload.lastInsertRowid))
    expect(post.cover_image_url).toBe('/uploads/__test__a.jpg')
  })

  test('createPost skips a leading video and picks the image as cover_image', async () => {
    const upload = await createUpload({
      original_name: 'b.jpg',
      stored_name: 'b.jpg',
      url_path: '/uploads/__test__b.jpg',
      mime_type: 'image/jpeg',
      size_bytes: 123,
    })
    createdUploadIds.push(upload.lastInsertRowid as number)

    const res = await createPost({
      title: '__test__ post with video then image',
      body_markdown: '![clip](/uploads/__test__c.mp4)\n\n![alt](/uploads/__test__b.jpg)',
    })
    createdPostIds.push(res.lastInsertRowid as number)

    const post = await getPost(res.lastInsertRowid as number)
    expect(String(post.cover_image)).toBe(String(upload.lastInsertRowid))
    expect(post.cover_image_url).toBe('/uploads/__test__b.jpg')
  })

  test('updatePost changes title and body', async () => {
    const res = await createPost({ title: '__test__ before', body_markdown: 'before' })
    createdPostIds.push(res.lastInsertRowid as number)

    await updatePost(res.lastInsertRowid as number, { title: '__test__ after', body_markdown: 'after' })

    const post = await getPost(res.lastInsertRowid as number)
    expect(post.title).toBe('__test__ after')
    expect(post.body_markdown).toBe('after')
  })

  test('updatePost skips a leading video and picks the image as cover_image', async () => {
    const upload = await createUpload({
      original_name: 'd.jpg',
      stored_name: 'd.jpg',
      url_path: '/uploads/__test__d.jpg',
      mime_type: 'image/jpeg',
      size_bytes: 123,
    })
    createdUploadIds.push(upload.lastInsertRowid as number)

    const res = await createPost({ title: '__test__ update cover', body_markdown: 'no media yet' })
    createdPostIds.push(res.lastInsertRowid as number)

    await updatePost(res.lastInsertRowid as number, {
      title: '__test__ update cover',
      body_markdown: '![clip](/uploads/__test__e.mp4)\n\n![alt](/uploads/__test__d.jpg)',
    })

    const post = await getPost(res.lastInsertRowid as number)
    expect(String(post.cover_image)).toBe(String(upload.lastInsertRowid))
    expect(post.cover_image_url).toBe('/uploads/__test__d.jpg')
  })

  test('listPosts includes the new post with a stripped-markdown excerpt', async () => {
    const res = await createPost({
      title: '__test__ list me',
      body_markdown: '**bold** intro text',
    })
    createdPostIds.push(res.lastInsertRowid as number)

    const posts = await listPosts()
    const found = posts.find((p: any) => p.id === res.lastInsertRowid)
    expect(found).toBeTruthy()
    expect(found.excerpt).toContain('bold intro text')
    expect(found.excerpt).not.toContain('**')
  })

  test('getPost returns null for a non-existent id', async () => {
    const post = await getPost(-1)
    expect(post).toBeNull()
  })

  test('upsertNotice creates then updates a single row', async () => {
    const original = await getNotice()

    await upsertNotice({ title: '__test__ notice', body_markdown: 'first version' })
    const afterFirst = await getNotice()
    expect(afterFirst.title).toBe('__test__ notice')
    expect(afterFirst.body_markdown).toBe('first version')

    await upsertNotice({ title: '__test__ notice v2', body_markdown: 'second version' })
    const afterSecond = await getNotice()
    expect(afterSecond.id).toBe(afterFirst.id)
    expect(afterSecond.title).toBe('__test__ notice v2')
    expect(afterSecond.body_markdown).toBe('second version')

    // restore whatever notice existed before this test ran
    if (original) {
      await upsertNotice({ title: original.title, body_markdown: original.body_markdown })
    }
  })

  test('createUser + getUserByUsername round-trip', async () => {
    const username = `__test__user_${Date.now()}`
    const res = await createUser({ username, password_hash: 'hashed', role: 'parent' })
    expect(res.lastInsertRowid).toBeTruthy()
    createdUserIds.push(res.lastInsertRowid as number)

    const user = await getUserByUsername(username)
    expect(user).not.toBeNull()
    expect(user.username).toBe(username)
    expect(user.role).toBe('parent')
  })

  test('createUser defaults role to member', async () => {
    const username = `__test__member_${Date.now()}`
    const res = await createUser({ username, password_hash: 'hashed' })
    createdUserIds.push(res.lastInsertRowid as number)

    const user = await getUserByUsername(username)
    expect(user.role).toBe('member')
  })

  test('createUser rejects a duplicate username', async () => {
    const username = `__test__dup_${Date.now()}`
    const res = await createUser({ username, password_hash: 'hashed' })
    createdUserIds.push(res.lastInsertRowid as number)

    await expect(createUser({ username, password_hash: 'hashed2' })).rejects.toThrow()
  })

  test('getUserByUsername returns null for an unknown username', async () => {
    const user = await getUserByUsername('__test__does_not_exist__')
    expect(user).toBeNull()
  })
})
