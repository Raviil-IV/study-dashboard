import type { ServerState } from '../store/useStore'
import type { Lesson, Mode } from '../types'

const LOCAL_DEFAULT_MODE = 'local-default'

export function normalizeState(state: ServerState): ServerState {
  const modes: Mode[] = state.modes?.length
    ? state.modes
    : [{ id: LOCAL_DEFAULT_MODE, name: 'Основной', createdAt: new Date().toISOString() }]
  const fallbackId = modes[0].id
  const lessons = (state.lessons ?? []).map((lesson) =>
    lesson.modeId ? lesson : ({ ...lesson, modeId: fallbackId } as Lesson),
  )
  return {
    ...state,
    modes,
    lessons,
    settings: { ...state.settings, activeModeId: state.settings?.activeModeId ?? null },
  }
}
