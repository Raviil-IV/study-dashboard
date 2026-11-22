import { describe, expect, it } from 'vitest'
import request from 'supertest'
import { app } from '../src/app'
import { settingsSchema } from '../src/lib/validation'
import { createAgent, signUp } from './helpers'

describe('settings', () => {
  it('requires auth', async () => {
    const res = await request(app).put('/api/settings').send({})
    expect(res.status).toBe(401)
  })

  it('saves and overwrites settings per user', async () => {
    const agent = createAgent()
    await signUp(agent, 'set1')
    const first = await agent.put('/api/settings').send({ theme: 'dark', pomodoroWorkMinutes: 30, pomodoroShortBreakMinutes: 5, pomodoroLongBreakMinutes: 15 })
    expect(first.status).toBe(200)
    expect(first.body.theme).toBe('dark')

    const second = await agent.put('/api/settings').send({ theme: 'light', pomodoroWorkMinutes: 25, pomodoroShortBreakMinutes: 5, pomodoroLongBreakMinutes: 15 })
    expect(second.status).toBe(200)
    expect(second.body.theme).toBe('light')
  })

  it('rejects invalid settings with 400', async () => {
    const agent = createAgent()
    await signUp(agent, 'set2')
    const res = await agent.put('/api/settings').send({ theme: 'dark', pomodoroWorkMinutes: 0, pomodoroShortBreakMinutes: 5, pomodoroLongBreakMinutes: 15 })
    expect(res.status).toBe(400)
  })

  const BASE = { theme: 'system', pomodoroWorkMinutes: 25, pomodoroShortBreakMinutes: 5, pomodoroLongBreakMinutes: 15 }

  it('stores the active mode and returns it from the state', async () => {
    const agent = createAgent()
    await signUp(agent, 'active-mode')
    const defaultMode = (await agent.get('/api/state')).body.modes[0].id
    const put = await agent.put('/api/settings').send({ ...BASE, activeModeId: defaultMode })
    expect(put.status).toBe(200)
    expect(put.body.activeModeId).toBe(defaultMode)
    const state = await agent.get('/api/state')
    expect(state.body.settings.activeModeId).toBe(defaultMode)
  })

  it('accepts null as «Общий»', async () => {
    const agent = createAgent()
    await signUp(agent, 'active-mode-null')
    const put = await agent.put('/api/settings').send({ ...BASE, activeModeId: null })
    expect(put.status).toBe(200)
    expect(put.body.activeModeId).toBeNull()
  })

  it('rejects a foreign active mode with 400 INVALID_MODE', async () => {
    const owner = createAgent()
    await signUp(owner, 'settings-owner')
    const foreignMode = (await owner.get('/api/state')).body.modes[0].id

    const agent = createAgent()
    await signUp(agent, 'settings-intruder')
    const res = await agent.put('/api/settings').send({ ...BASE, activeModeId: foreignMode })
    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('INVALID_MODE')
  })

  it('keeps the active mode when the field is omitted by a legacy client', async () => {
    const agent = createAgent()
    await signUp(agent, 'active-mode-legacy')
    const modeId = (await agent.get('/api/state')).body.modes[0].id
    await agent.put('/api/settings').send({ ...BASE, activeModeId: modeId })

    const res = await agent.put('/api/settings').send({ ...BASE, theme: 'dark' })
    expect(res.status).toBe(200)
    expect(res.body.activeModeId).toBe(modeId)
    const state = await agent.get('/api/state')
    expect(state.body.settings.activeModeId).toBe(modeId)
  })
})

describe('settingsSchema', () => {
  const base = { theme: 'system', pomodoroWorkMinutes: 25, pomodoroShortBreakMinutes: 5, pomodoroLongBreakMinutes: 15 }
  const limits = {
    pomodoroWorkMinutes: 120,
    pomodoroShortBreakMinutes: 60,
    pomodoroLongBreakMinutes: 120,
  } as const

  for (const [field, max] of Object.entries(limits)) {
    it(`accepts ${field} at the min and max bounds`, () => {
      expect(settingsSchema.safeParse({ ...base, [field]: 1 }).success).toBe(true)
      expect(settingsSchema.safeParse({ ...base, [field]: max }).success).toBe(true)
    })

    it(`rejects ${field} above max and at zero`, () => {
      expect(settingsSchema.safeParse({ ...base, [field]: max + 1 }).success).toBe(false)
      expect(settingsSchema.safeParse({ ...base, [field]: 0 }).success).toBe(false)
    })
  }
})
