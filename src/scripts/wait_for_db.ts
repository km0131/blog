import { sql } from '../lib/db'

const MAX_ATTEMPTS = 30
const DELAY_MS = 1000

async function main() {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      await sql`SELECT 1`
      console.log('Database is reachable')
      await sql.end()
      return
    } catch (err) {
      console.log(`Waiting for database... (${attempt}/${MAX_ATTEMPTS}): ${String(err)}`)
      await new Promise((resolve) => setTimeout(resolve, DELAY_MS))
    }
  }
  console.error('Database did not become reachable in time')
  process.exit(1)
}

main()
