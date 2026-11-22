import type { Lesson, Mode } from '../types'

export const MODE_NAME_MAX = 40
const RESERVED_MODE_NAME = 'общий'

export function validateModeName(name: string): string | null {
  const trimmed = name.trim()
  if (!trimmed) return 'Введите название режима'
  if (trimmed.length > MODE_NAME_MAX) return `Название не длиннее ${MODE_NAME_MAX} символов`
  if (trimmed.toLowerCase() === RESERVED_MODE_NAME) return 'Это название зарезервировано'
  return null
}

export function resolveActiveModeId(modes: Mode[], activeModeId: string | null | undefined): string | null {
  if (!activeModeId) return null
  return modes.some((m) => m.id === activeModeId) ? activeModeId : null
}

export function lessonsForMode(lessons: Lesson[], modeId: string | null): Lesson[] {
  return modeId === null ? lessons : lessons.filter((l) => l.modeId === modeId)
}

export function modeName(modes: Mode[], id: string | null): string {
  if (id === null) return 'Общий'
  return modes.find((m) => m.id === id)?.name ?? 'Общий'
}
