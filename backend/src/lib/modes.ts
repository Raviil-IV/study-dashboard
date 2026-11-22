import { and, asc, eq } from 'drizzle-orm'
import { db } from '../db/client'
import { modes } from '../db/schema'

export const RESERVED_MODE_NAME = 'общий'
export const MODE_NAME_MAX = 40

export function normalizeModeName(name: string): string {
  return name.trim().toLowerCase()
}

export async function defaultModeId(userId: string): Promise<string | null> {
  const [row] = await db
    .select({ id: modes.id })
    .from(modes)
    .where(eq(modes.userId, userId))
    .orderBy(asc(modes.createdAt), asc(modes.id))
    .limit(1)
  return row?.id ?? null
}

export async function ownMode(userId: string, modeId: string) {
  const [row] = await db
    .select()
    .from(modes)
    .where(and(eq(modes.id, modeId), eq(modes.userId, userId)))
  return row
}
