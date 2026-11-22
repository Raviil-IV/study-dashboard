import express from 'express'
import cookieParser from 'cookie-parser'
import { authRouter } from './routes/auth'
import { stateRouter } from './routes/state'
import { settingsRouter } from './routes/settings'
import { gameRecordsRouter } from './routes/gameRecords'
import { createEntityRouter } from './routes/entities'
import { deadlines, focusSessions, lessons, notes, tasks } from './db/schema'
import { deadlineSchema, focusSessionSchema, lessonSchema, noteSchema, taskSchema } from './lib/validation'
import { requireAuth } from './middleware/auth'
import { HttpError } from './lib/errors'
import { defaultModeId, ownMode } from './lib/modes'
import { requestLogger } from './middleware/requestLogger'
import { requireAdmin } from './middleware/admin'
import { adminRouter } from './routes/admin'
import { ranepaRouter } from './routes/ranepa'
import { modesRouter } from './routes/modes'
import { errorHandler } from './middleware/error'

export const app = express()

app.set('trust proxy', 1)

app.disable('x-powered-by')
app.use(express.json())
app.use(cookieParser())
app.use(requestLogger)

app.use('/api/auth', authRouter)
app.use('/api/state', requireAuth, stateRouter)
app.use(
  '/api/lessons',
  requireAuth,
  createEntityRouter(lessons, lessonSchema, {
    crossFieldKeys: ['startTime', 'endTime'],
    beforeWrite: async (userId, data, operation) => {
      if (data.modeId === undefined) {
        if (operation !== 'create') return
        const id = await defaultModeId(userId)
        if (!id) throw new HttpError(400, 'INVALID_MODE', 'У пользователя нет режимов')
        return { modeId: id }
      }
      const mode = await ownMode(userId, String(data.modeId))
      if (!mode) throw new HttpError(400, 'INVALID_MODE', 'Режим не найден')
    },
  }),
)
app.use('/api/tasks', requireAuth, createEntityRouter(tasks, taskSchema))
app.use('/api/deadlines', requireAuth, createEntityRouter(deadlines, deadlineSchema))
app.use('/api/notes', requireAuth, createEntityRouter(notes, noteSchema))
app.use('/api/focus-sessions', requireAuth, createEntityRouter(focusSessions, focusSessionSchema))
app.use('/api/settings', requireAuth, settingsRouter)
app.use('/api/game-records', requireAuth, gameRecordsRouter)
app.use('/api/admin', requireAuth, requireAdmin, adminRouter)
app.use('/api/ranepa', requireAuth, ranepaRouter)
app.use('/api/modes', requireAuth, modesRouter)
app.use(errorHandler)
