import { Router } from 'express'
import { and, eq, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { modes, users, visits } from '../db/schema'
import { loginSchema, registerSchema } from '../lib/validation'
import { hashPassword, verifyPassword } from '../lib/password'
import { createLimiter } from '../lib/rateLimit'
import { COOKIE_NAME, clearAuthCookie, setAuthCookie } from '../lib/cookies'
import { verifyToken, type TokenPayload } from '../lib/jwt'
import { requireAuth } from '../middleware/auth'
import { logger } from '../lib/logger'

const log = logger.child({ module: 'auth' })

export const authRouter = Router()

const authLimiter = createLimiter({
  windowMs: 60_000,
  limit: 10,
})

authRouter.post('/register', authLimiter, async (req, res, next) => {
  try {
    const { login, password } = registerSchema.parse(req.body)
    const existing = await db.select().from(users).where(eq(users.login, login))
    if (existing.length > 0) {
      res.status(409).json({ error: { code: 'LOGIN_TAKEN', message: 'Логин уже занят' } })
      return
    }
    const passwordHash = await hashPassword(password)
    const user = await db.transaction(async (tx) => {
      const [created] = await tx.insert(users).values({ login, passwordHash }).returning()
      await tx.insert(visits).values({ userId: created.id })
      await tx.insert(modes).values({ userId: created.id, name: 'Основной' })
      return created
    })
    setAuthCookie(res, user.id, user.tokenVersion)
    log.info({ userId: user.id, login }, 'user registered')
    res.status(201).json({ id: user.id, login: user.login, role: user.role })
  } catch (err) {
    next(err)
  }
})

authRouter.post('/login', authLimiter, async (req, res, next) => {
  try {
    const { login, password } = loginSchema.parse(req.body)
    const [user] = await db.select().from(users).where(eq(users.login, login))
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      log.warn({ login }, 'invalid credentials')
      res.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Неверный логин или пароль' } })
      return
    }
    setAuthCookie(res, user.id, user.tokenVersion)
    await db.insert(visits).values({ userId: user.id })
    log.info({ userId: user.id, login }, 'user logged in')
    res.json({ id: user.id, login: user.login, role: user.role })
  } catch (err) {
    next(err)
  }
})

function payloadFromToken(token: string): TokenPayload | undefined {
  try {
    return verifyToken(token)
  } catch {
    return undefined
  }
}

authRouter.post('/logout', async (req, res, next) => {
  try {
    const token = (req.cookies as Record<string, string> | undefined)?.[COOKIE_NAME] ?? ''
    const payload = payloadFromToken(token)
    if (payload) {
      await db
        .update(users)
        .set({ tokenVersion: sql`${users.tokenVersion} + 1` })
        .where(and(eq(users.id, payload.userId), eq(users.tokenVersion, payload.tv ?? 0)))
    }
    clearAuthCookie(res)
    res.status(204).end()
  } catch (err) {
    next(err)
  }
})

authRouter.get('/me', requireAuth, async (req, res, next) => {
  try {
    const [user] = await db.select().from(users).where(eq(users.id, req.userId))
    if (!user) {
      log.warn({ userId: req.userId }, 'user not found')
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Пользователь не найден' } })
      return
    }
    log.debug({ userId: user.id }, 'user fetched')
    await db.insert(visits).values({ userId: user.id })
    res.json({ id: user.id, login: user.login, role: user.role })
  } catch (err) {
    next(err)
  }
})
