import { Router } from 'express'
import { eq } from 'drizzle-orm'
import { db } from '../db/client'
import { settings as settingsTable } from '../db/schema'
import { HttpError } from '../lib/errors'
import { ownMode } from '../lib/modes'
import { settingsSchema } from '../lib/validation'

export const settingsRouter = Router()

settingsRouter.put('/', async (req, res, next) => {
  try {
    const parsed = settingsSchema.parse(req.body)
    // Старый фронтенд не присылает activeModeId — сохраняем текущий выбор,
    // а не сбрасываем его в «Общий».
    let activeModeId = parsed.activeModeId
    if (activeModeId === undefined) {
      const [current] = await db
        .select({ activeModeId: settingsTable.activeModeId })
        .from(settingsTable)
        .where(eq(settingsTable.userId, req.userId))
      activeModeId = current?.activeModeId ?? null
    }
    if (activeModeId && !(await ownMode(req.userId, activeModeId))) {
      throw new HttpError(400, 'INVALID_MODE', 'Режим не найден')
    }
    const row = {
      theme: parsed.theme,
      pomodoroWorkMinutes: parsed.pomodoroWorkMinutes,
      pomodoroShortBreakMinutes: parsed.pomodoroShortBreakMinutes,
      pomodoroLongBreakMinutes: parsed.pomodoroLongBreakMinutes,
      activeModeId,
    }
    await db
      .insert(settingsTable)
      .values({ userId: req.userId, ...row })
      .onConflictDoUpdate({ target: settingsTable.userId, set: row })
    res.json({ ...parsed, activeModeId })
  } catch (err) {
    next(err)
  }
})
