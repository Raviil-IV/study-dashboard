import { beforeEach } from 'vitest'
import { sql } from 'drizzle-orm'
import { db } from '../src/db/client'

beforeEach(async () => {
  await db.execute(
    sql`TRUNCATE TABLE modes, visits, lessons, tasks, deadlines, notes, focus_sessions, settings, game_records, ranepa_imports, users RESTART IDENTITY CASCADE`,
  )
})
