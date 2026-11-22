import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import { db } from '../src/db/client'
import { lessons, modes, ranepaImports, settings } from '../src/db/schema'
import { createAgent, signUp } from './helpers'

type Agent = ReturnType<typeof createAgent>

async function createMode(agent: Agent, name: string): Promise<{ id: string; name: string }> {
  const res = await agent.post('/api/modes').send({ name })
  expect(res.status).toBe(201)
  return res.body
}

describe('modes', () => {
  it('creates a mode with a client-provided uuid', async () => {
    const agent = createAgent()
    await signUp(agent, 'mode-create')
    const id = randomUUID()
    const res = await agent.post('/api/modes').send({ id, name: 'Учёба' })
    expect(res.status).toBe(201)
    expect(res.body).toMatchObject({ id, name: 'Учёба' })
  })

  it('rejects a duplicate name ignoring case', async () => {
    const agent = createAgent()
    await signUp(agent, 'mode-dup')
    await createMode(agent, 'Учёба')
    const res = await agent.post('/api/modes').send({ name: 'учёба' })
    expect(res.status).toBe(409)
    expect(res.body.error.code).toBe('MODE_NAME_TAKEN')
  })

  it('rejects the reserved name «Общий» ignoring case', async () => {
    const agent = createAgent()
    await signUp(agent, 'mode-reserved')
    const res = await agent.post('/api/modes').send({ name: 'общий' })
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('RESERVED_MODE_NAME')
  })

  it('rejects empty and too long names', async () => {
    const agent = createAgent()
    await signUp(agent, 'mode-length')
    expect((await agent.post('/api/modes').send({ name: '   ' })).status).toBe(400)
    expect((await agent.post('/api/modes').send({ name: 'x'.repeat(41) })).status).toBe(400)
  })

  it('renames a mode and allows changing its case', async () => {
    const agent = createAgent()
    await signUp(agent, 'mode-rename')
    const mode = await createMode(agent, 'Учёба')
    const res = await agent.patch(`/api/modes/${mode.id}`).send({ name: 'учёба' })
    expect(res.status).toBe(200)
    expect(res.body.name).toBe('учёба')
  })

  it('refuses to delete the last real mode', async () => {
    const agent = createAgent()
    await signUp(agent, 'mode-last')
    const state = await agent.get('/api/state')
    const res = await agent.delete(`/api/modes/${state.body.modes[0].id}`)
    expect(res.status).toBe(409)
    expect(res.body.error.code).toBe('LAST_MODE')
  })

  it('deletes a mode with its lessons and imports and clears the active mode', async () => {
    const agent = createAgent()
    const { res: reg } = await signUp(agent, 'mode-delete')
    const mode = await createMode(agent, 'Учёба')
    const lesson = await agent
      .post('/api/lessons')
      .send({ title: 'Пара', type: 'weekly', weekday: 1, startTime: '09:00', endTime: '10:30', modeId: mode.id })
    expect(lesson.status).toBe(201)
    await db.insert(ranepaImports).values({ userId: reg.body.id, modeId: mode.id, url: 'https://spb.ranepa.ru/raspisanie/x/', groups: [] })
    await db.insert(settings).values({
      userId: reg.body.id,
      theme: 'system',
      pomodoroWorkMinutes: 25,
      pomodoroShortBreakMinutes: 5,
      pomodoroLongBreakMinutes: 15,
      activeModeId: mode.id,
    })

    const res = await agent.delete(`/api/modes/${mode.id}`)
    expect(res.status).toBe(204)

    expect(await db.select().from(lessons).where(eq(lessons.modeId, mode.id))).toHaveLength(0)
    expect(await db.select().from(ranepaImports).where(eq(ranepaImports.modeId, mode.id))).toHaveLength(0)
    const [row] = await db.select().from(settings).where(eq(settings.userId, reg.body.id))
    expect(row.activeModeId).toBeNull()
  })

  it('returns 404 when another user deletes the mode', async () => {
    const owner = createAgent()
    await signUp(owner, 'mode-owner-2')
    const mode = await createMode(owner, 'Мой режим')

    const intruder = createAgent()
    await signUp(intruder, 'mode-intruder-2')
    const res = await intruder.delete(`/api/modes/${mode.id}`)
    expect(res.status).toBe(404)
  })

  it('returns 404 when renaming a foreign mode', async () => {
    const owner = createAgent()
    await signUp(owner, 'mode-owner-3')
    const mode = await createMode(owner, 'Мой режим')

    const intruder = createAgent()
    await signUp(intruder, 'mode-intruder-3')
    const res = await intruder.patch(`/api/modes/${mode.id}`).send({ name: 'Взлом' })
    expect(res.status).toBe(404)
  })

  it('keeps the database list and the API list in sync', async () => {
    const agent = createAgent()
    const { res: reg } = await signUp(agent, 'mode-list')
    await createMode(agent, 'Учёба')
    const rows = await db.select().from(modes).where(eq(modes.userId, reg.body.id))
    const state = await agent.get('/api/state')
    expect(rows).toHaveLength(2)
    expect(state.body.modes.map((m: { name: string }) => m.name).sort()).toEqual(['Основной', 'Учёба'])
  })
})
