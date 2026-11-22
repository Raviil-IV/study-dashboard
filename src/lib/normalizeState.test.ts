import { describe, expect, it } from 'vitest'
import { normalizeState } from './normalizeState'
import type { ServerState } from '../store/useStore'

const settings = { theme: 'system' as const, pomodoroWorkMinutes: 25, pomodoroShortBreakMinutes: 5, pomodoroLongBreakMinutes: 15 }
const base = {
  lessons: [],
  tasks: [],
  deadlines: [],
  notes: [],
  focusSessions: [],
  settings,
  gameRecords: { memory: {}, snake: {}, minesweeper: {} },
} as unknown as ServerState

describe('normalizeState', () => {
  it('adds a synthetic default mode for an old cache', () => {
    const legacy = {
      ...base,
      lessons: [{ id: 'l1', title: 'Пара', type: 'weekly', weekday: 1, startTime: '09:00', endTime: '10:30' }],
    } as unknown as ServerState
    const state = normalizeState(legacy)
    expect(state.modes).toHaveLength(1)
    expect(state.modes[0]).toMatchObject({ id: 'local-default', name: 'Основной' })
    expect(state.lessons[0].modeId).toBe('local-default')
    expect(state.settings.activeModeId).toBeNull()
  })

  it('keeps real modes and only fills missing mode ids', () => {
    const modes = [{ id: 'm1', name: 'Основной', createdAt: '2026-01-01T00:00:00.000Z' }]
    const state = normalizeState({
      ...base,
      modes,
      lessons: [{ id: 'l1', title: 'Пара', type: 'weekly', weekday: 1, startTime: '09:00', endTime: '10:30' }],
    } as unknown as ServerState)
    expect(state.modes).toEqual(modes)
    expect(state.lessons[0].modeId).toBe('m1')
  })
})
