import { describe, expect, it } from 'vitest'
import type { Lesson, Mode } from '../types'
import { lessonsForMode, modeName, resolveActiveModeId, validateModeName } from './modes'

const modes: Mode[] = [
  { id: 'm1', name: 'Основной', createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'm2', name: 'Учёба', createdAt: '2026-01-02T00:00:00.000Z' },
]
const lessons: Lesson[] = [
  { id: 'l1', modeId: 'm1', title: 'Пара 1', type: 'weekly', weekday: 1, startTime: '09:00', endTime: '10:00' },
  { id: 'l2', modeId: 'm2', title: 'Пара 2', type: 'weekly', weekday: 2, startTime: '09:00', endTime: '10:00' },
]

describe('modes helpers', () => {
  it('resolves the active mode and falls back to «Общий»', () => {
    expect(resolveActiveModeId(modes, 'm2')).toBe('m2')
    expect(resolveActiveModeId(modes, null)).toBeNull()
    expect(resolveActiveModeId(modes, 'gone')).toBeNull()
  })

  it('filters lessons by mode, keeping all for «Общий»', () => {
    expect(lessonsForMode(lessons, null)).toHaveLength(2)
    expect(lessonsForMode(lessons, 'm2').map((l) => l.id)).toEqual(['l2'])
  })

  it('names modes', () => {
    expect(modeName(modes, null)).toBe('Общий')
    expect(modeName(modes, 'm2')).toBe('Учёба')
    expect(modeName(modes, 'gone')).toBe('Общий')
  })

  it('validates mode names', () => {
    expect(validateModeName('')).toBe('Введите название режима')
    expect(validateModeName('x'.repeat(41))).toBe('Название не длиннее 40 символов')
    expect(validateModeName('Общий')).toBe('Это название зарезервировано')
    expect(validateModeName('общий')).toBe('Это название зарезервировано')
    expect(validateModeName('Учёба')).toBeNull()
  })
})
