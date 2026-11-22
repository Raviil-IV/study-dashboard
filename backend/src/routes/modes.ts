import { Router } from 'express'
import { and, count, eq, ne, sql } from 'drizzle-orm'
import { z } from 'zod'
import { db } from '../db/client'
import { modes } from '../db/schema'
import { modeSchema } from '../lib/validation'
import { HttpError } from '../lib/errors'
import { normalizeModeName, RESERVED_MODE_NAME } from '../lib/modes'

export const modesRouter = Router()

const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const idParam = z.object({ id: z.string().uuid() })

function assertNameAllowed(name: string): void {
  if (normalizeModeName(name) === RESERVED_MODE_NAME) {
    throw new HttpError(400, 'RESERVED_MODE_NAME', 'Это название зарезервировано')
  }
}

async function nameTaken(userId: string, name: string, excludeId?: string) {
  const [row] = await db
    .select({ id: modes.id })
    .from(modes)
    .where(
      and(
        eq(modes.userId, userId),
        sql`lower(${modes.name}) = ${normalizeModeName(name)}`,
        ...(excludeId ? [ne(modes.id, excludeId)] : []),
      ),
    )
  return row
}

modesRouter.post('/', async (req, res, next) => {
  try {
    const body = req.body as Record<string, unknown>
    if (!body.id || typeof body.id !== 'string' || !uuidRegex.test(body.id)) {
      body.id = crypto.randomUUID()
    }
    const parsed = modeSchema.parse(body)
    assertNameAllowed(parsed.name)
    if (await nameTaken(req.userId, parsed.name)) {
      throw new HttpError(409, 'MODE_NAME_TAKEN', 'Режим с таким названием уже есть')
    }
    const [row] = await db.insert(modes).values({ ...parsed, userId: req.userId }).returning()
    res.status(201).json(row)
  } catch (err) {
    next(err)
  }
})

modesRouter.patch('/:id', async (req, res, next) => {
  try {
    const { id } = idParam.parse(req.params)
    const parsed = modeSchema.parse(req.body)
    const [existing] = await db
      .select()
      .from(modes)
      .where(and(eq(modes.id, id), eq(modes.userId, req.userId)))
    if (!existing) throw new HttpError(404, 'NOT_FOUND', 'Режим не найден')
    assertNameAllowed(parsed.name)
    if (await nameTaken(req.userId, parsed.name, id)) {
      throw new HttpError(409, 'MODE_NAME_TAKEN', 'Режим с таким названием уже есть')
    }
    const [row] = await db
      .update(modes)
      .set({ name: parsed.name })
      .where(and(eq(modes.id, id), eq(modes.userId, req.userId)))
      .returning()
    res.json(row)
  } catch (err) {
    next(err)
  }
})

modesRouter.delete('/:id', async (req, res, next) => {
  try {
    const { id } = idParam.parse(req.params)
    const [existing] = await db
      .select()
      .from(modes)
      .where(and(eq(modes.id, id), eq(modes.userId, req.userId)))
    if (!existing) throw new HttpError(404, 'NOT_FOUND', 'Режим не найден')
    const [row] = await db.select({ n: count() }).from(modes).where(eq(modes.userId, req.userId))
    if (Number(row.n) <= 1) {
      throw new HttpError(409, 'LAST_MODE', 'Нельзя удалить последний режим')
    }
    await db.delete(modes).where(and(eq(modes.id, id), eq(modes.userId, req.userId)))
    res.status(204).end()
  } catch (err) {
    next(err)
  }
})
