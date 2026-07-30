import { sql, getUserByUsername, createUser } from '../lib/db'
import { hashPassword } from '../lib/auth'

async function main() {
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS posts (
        id SERIAL PRIMARY KEY,
        title TEXT NOT NULL,
        body_markdown TEXT NOT NULL,
        cover_image TEXT,
        upload_id INTEGER,
        tags TEXT,
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ
      )
    `

    await sql`
      CREATE TABLE IF NOT EXISTS uploads (
        id SERIAL PRIMARY KEY,
        original_name TEXT NOT NULL,
        stored_name TEXT NOT NULL,
        url_path TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      )
    `

    await sql`
      CREATE TABLE IF NOT EXISTS notices (
        id SERIAL PRIMARY KEY,
        title TEXT NOT NULL,
        body_markdown TEXT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      )
    `

    await sql`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'member',
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      )
    `
    console.log('Initialized PostgreSQL schema')

    // Safety net for pre-existing databases created before upload_id existed.
    await sql`ALTER TABLE posts ADD COLUMN IF NOT EXISTS upload_id INTEGER`

    const noticeRows = await sql`SELECT id FROM notices ORDER BY id ASC LIMIT 1`
    if (!noticeRows.length) {
      await sql`
        INSERT INTO notices (title, body_markdown)
        VALUES ('お知らせ', 'ここにお知らせを書けます。')
      `
      console.log('Inserted default notice row')
    }

    const parentUsername = process.env.PARENT_USERNAME
    const parentPassword = process.env.PARENT_PASSWORD
    if (parentUsername && parentPassword) {
      const existing = await getUserByUsername(parentUsername)
      if (!existing) {
        const password_hash = await hashPassword(parentPassword)
        await createUser({ username: parentUsername, password_hash, role: 'parent' })
        console.log(`Created parent account "${parentUsername}"`)
      }
    }

    console.log('Database setup complete')
  } catch (err) {
    console.error('Failed to initialize database schema:', String(err))
    process.exitCode = 1
  } finally {
    await sql.end()
  }
}

main()
