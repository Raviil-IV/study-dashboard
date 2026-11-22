import { create } from 'zustand'
import type { Deadline, FocusSession, Lesson, Mode, Note, Settings, Task } from '../types'
import type { GameId, GameDifficulty, GameRecord } from '../lib/games/types'
import { EMPTY_GAME_RECORDS } from '../lib/games/types'
import { api } from '../lib/api'
import { notifyError } from '../lib/toast'
import { uid } from '../lib/id'
import { createLogger } from '../lib/logger'
import { normalizeState } from '../lib/normalizeState'

const log = createLogger('Store')

export type TaskInput = Omit<Task, 'id' | 'createdAt'>
export type NoteInput = Omit<Note, 'id' | 'createdAt' | 'updatedAt'>

export interface StoreState {
  lessons: Lesson[]
  tasks: Task[]
  deadlines: Deadline[]
  notes: Note[]
  focusSessions: FocusSession[]
  settings: Settings
  modes: Mode[]
  gameRecords: GameRecord
  addLesson: (input: Omit<Lesson, 'id'>) => void
  updateLesson: (id: string, patch: Partial<Lesson>) => void
  removeLesson: (id: string) => void
  applyRanepaImport: (url: string, modeId: string, lessons: Lesson[]) => void
  removeRanepaImports: (modeId: string) => void
  addTask: (input: TaskInput) => void
  updateTask: (id: string, patch: Partial<Task>) => void
  removeTask: (id: string) => void
  toggleTask: (id: string) => void
  addDeadline: (input: Omit<Deadline, 'id' | 'createdAt'>) => void
  updateDeadline: (id: string, patch: Partial<Deadline>) => void
  removeDeadline: (id: string) => void
  addNote: (input: NoteInput) => void
  updateNote: (id: string, patch: Partial<Note>) => void
  removeNote: (id: string) => void
  togglePinNote: (id: string) => void
  addFocusSession: (input: Omit<FocusSession, 'id' | 'startedAt'>) => void
  updateSettings: (patch: Partial<Settings>) => void
  addMode: (name: string) => Promise<Mode | null>
  renameMode: (id: string, name: string) => Promise<boolean>
  removeMode: (id: string) => Promise<boolean>
  setActiveMode: (id: string | null) => void
  submitGameRecord: (game: GameId, difficulty: GameDifficulty, value: number) => Promise<boolean>
  hydrate: (state: ServerState) => void
  resetLocal: () => void
}

export type ServerState = Pick<StoreState, 'lessons' | 'tasks' | 'deadlines' | 'notes' | 'focusSessions' | 'settings' | 'modes' | 'gameRecords'>

const EMPTY_STATE: ServerState = {
  lessons: [],
  tasks: [],
  deadlines: [],
  notes: [],
  focusSessions: [],
  settings: {
    theme: 'system',
    pomodoroWorkMinutes: 25,
    pomodoroShortBreakMinutes: 5,
    pomodoroLongBreakMinutes: 15,
    activeModeId: null,
  },
  modes: [],
  gameRecords: EMPTY_GAME_RECORDS,
}

function rollback<T extends { id: string }>(items: T[], id: string, prev: T): T[] {
  return items.map((item) => (item.id === id ? { ...prev } : item))
}

function normalizeSettings(next: Settings, modes: Mode[]): Settings {
  return next.activeModeId && !modes.some((m) => m.id === next.activeModeId)
    ? { ...next, activeModeId: null }
    : next
}

export const useStore = create<StoreState>((set, get) => ({
  ...EMPTY_STATE,

  addLesson: (input) => {
    const lesson = { ...input, id: uid() }
    set((s) => ({ lessons: [...s.lessons, lesson] }))
    log.info('lesson added locally', { lessonId: lesson.id })
    void api.post<Lesson>('/lessons', lesson)
      .then((created) => {
        if (!created?.id) return
        set((s) => ({ lessons: s.lessons.map((l) => (l.id === lesson.id ? created : l)) }))
      })
      .catch((err) => {
        set((s) => ({ lessons: s.lessons.filter((l) => l.id !== lesson.id) }))
        notifyError(err)
      })
  },
  updateLesson: (id, patch) => {
    const prev = get().lessons.find((l) => l.id === id)
    set((s) => ({ lessons: s.lessons.map((l) => (l.id === id ? { ...l, ...patch } : l)) }))
    if (prev) {
      log.info('lesson updated locally', { lessonId: id })
      void api.patch<Lesson>(`/lessons/${id}`, patch).catch((err) => {
        set((s) => ({ lessons: rollback(s.lessons, id, prev) }))
        notifyError(err)
      })
    }
  },
  removeLesson: (id) => {
    const prev = get().lessons
    set((s) => ({ lessons: s.lessons.filter((l) => l.id !== id) }))
    log.info('lesson removed locally', { lessonId: id })
    void api.delete(`/lessons/${id}`).catch((err) => {
      set({ lessons: prev })
      notifyError(err)
    })
  },

  applyRanepaImport: (url, modeId, imported) => {
    set((s) => ({
      lessons: [...s.lessons.filter((l) => !(l.sourceUrl === url && l.modeId === modeId)), ...imported],
    }))
    log.info('ranepa import applied', { url, modeId, count: imported.length })
  },

  removeRanepaImports: (modeId) => {
    const prev = get().lessons
    set((s) => ({ lessons: s.lessons.filter((l) => !(l.sourceUrl && l.modeId === modeId)) }))
    log.info('ranepa imports removed locally', { modeId })
    void api.delete(`/ranepa/import?modeId=${modeId}`).catch((err) => {
      set({ lessons: prev })
      notifyError(err)
    })
  },

  addTask: (input) => {
    const task: Task = { ...input, id: uid(), createdAt: new Date().toISOString() }
    set((s) => ({ tasks: [...s.tasks, task] }))
    log.info('task added locally', { taskId: task.id })
    void api.post<Task>('/tasks', task)
      .then((created) => {
        if (!created?.id) return
        set((s) => ({ tasks: s.tasks.map((t) => (t.id === task.id ? created : t)) }))
      })
      .catch((err) => {
        set((s) => ({ tasks: s.tasks.filter((t) => t.id !== task.id) }))
        notifyError(err)
      })
  },
  updateTask: (id, patch) => {
    const prev = get().tasks.find((t) => t.id === id)
    const statusChanged = prev !== undefined && patch.status !== undefined && patch.status !== prev.status
    const nextPatch: Partial<Task> = statusChanged
      ? { ...patch, completedAt: patch.status === 'done' ? new Date().toISOString() : null }
      : patch
    set((s) => ({ tasks: s.tasks.map((t) => (t.id === id ? { ...t, ...nextPatch } : t)) }))
    if (prev) {
      log.info('task updated locally', { taskId: id })
      void api.patch<Task>(`/tasks/${id}`, nextPatch).catch((err) => {
        set((s) => ({ tasks: rollback(s.tasks, id, prev) }))
        notifyError(err)
      })
    }
  },
  removeTask: (id) => {
    const prev = get().tasks
    set((s) => ({ tasks: s.tasks.filter((t) => t.id !== id) }))
    log.info('task removed locally', { taskId: id })
    void api.delete(`/tasks/${id}`).catch((err) => {
      set({ tasks: prev })
      notifyError(err)
    })
  },
  toggleTask: (id) => {
    const task = get().tasks.find((t) => t.id === id)
    if (!task) return
    const patch = task.status === 'done'
      ? { status: 'todo' as const, completedAt: null }
      : { status: 'done' as const, completedAt: new Date().toISOString() }
    set((s) => ({ tasks: s.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)) }))
    log.info('task toggled locally', { taskId: id, newStatus: patch.status })
    void api.patch<Task>(`/tasks/${id}`, patch).catch((err) => {
      set((s) => ({ tasks: rollback(s.tasks, id, task) }))
      notifyError(err)
    })
  },

  addDeadline: (input) => {
    const deadline: Deadline = { ...input, id: uid(), createdAt: new Date().toISOString() }
    set((s) => ({ deadlines: [...s.deadlines, deadline] }))
    log.info('deadline added locally', { deadlineId: deadline.id })
    void api.post<Deadline>('/deadlines', deadline)
      .then((created) => {
        if (!created?.id) return
        set((s) => ({ deadlines: s.deadlines.map((d) => (d.id === deadline.id ? created : d)) }))
      })
      .catch((err) => {
        set((s) => ({ deadlines: s.deadlines.filter((d) => d.id !== deadline.id) }))
        notifyError(err)
      })
  },
  updateDeadline: (id, patch) => {
    const prev = get().deadlines.find((d) => d.id === id)
    set((s) => ({ deadlines: s.deadlines.map((d) => (d.id === id ? { ...d, ...patch } : d)) }))
    if (prev) {
      log.info('deadline updated locally', { deadlineId: id })
      void api.patch<Deadline>(`/deadlines/${id}`, patch).catch((err) => {
        set((s) => ({ deadlines: rollback(s.deadlines, id, prev) }))
        notifyError(err)
      })
    }
  },
  removeDeadline: (id) => {
    const prev = get().deadlines
    set((s) => ({ deadlines: s.deadlines.filter((d) => d.id !== id) }))
    log.info('deadline removed locally', { deadlineId: id })
    void api.delete(`/deadlines/${id}`).catch((err) => {
      set({ deadlines: prev })
      notifyError(err)
    })
  },

  addNote: (input) => {
    const now = new Date().toISOString()
    const note: Note = { ...input, id: uid(), createdAt: now, updatedAt: now }
    set((s) => ({ notes: [...s.notes, note] }))
    log.info('note added locally', { noteId: note.id })
    void api.post<Note>('/notes', note)
      .then((created) => {
        if (!created?.id) return
        set((s) => ({ notes: s.notes.map((n) => (n.id === note.id ? created : n)) }))
      })
      .catch((err) => {
        set((s) => ({ notes: s.notes.filter((n) => n.id !== note.id) }))
        notifyError(err)
      })
  },
  updateNote: (id, patch) => {
    const prev = get().notes.find((n) => n.id === id)
    const nextPatch = { ...patch, updatedAt: new Date().toISOString() }
    set((s) => ({ notes: s.notes.map((n) => (n.id === id ? { ...n, ...nextPatch } : n)) }))
    if (prev) {
      log.info('note updated locally', { noteId: id })
      void api.patch<Note>(`/notes/${id}`, nextPatch).catch((err) => {
        set((s) => ({ notes: rollback(s.notes, id, prev) }))
        notifyError(err)
      })
    }
  },
  removeNote: (id) => {
    const prev = get().notes
    set((s) => ({ notes: s.notes.filter((n) => n.id !== id) }))
    log.info('note removed locally', { noteId: id })
    void api.delete(`/notes/${id}`).catch((err) => {
      set({ notes: prev })
      notifyError(err)
    })
  },
  togglePinNote: (id) => {
    const prev = get().notes.find((n) => n.id === id)
    if (!prev) return
    set((s) => ({ notes: s.notes.map((n) => (n.id === id ? { ...n, pinned: !n.pinned } : n)) }))
    const pinned = !prev.pinned
    log.info('note pinned toggled locally', { noteId: id, pinned })
    void api.patch<Note>(`/notes/${id}`, { pinned }).catch((err) => {
      set((s) => ({ notes: rollback(s.notes, id, prev) }))
      notifyError(err)
    })
  },

  addFocusSession: (input) => {
    const session: FocusSession = { ...input, id: uid(), startedAt: new Date().toISOString() }
    set((s) => ({ focusSessions: [...s.focusSessions, session] }))
    log.info('focus session added locally', { sessionId: session.id })
    void api.post<FocusSession>('/focus-sessions', session)
      .then((created) => {
        if (!created?.id) return
        set((s) => ({ focusSessions: s.focusSessions.map((f) => (f.id === session.id ? created : f)) }))
      })
      .catch((err) => {
        set((s) => ({ focusSessions: s.focusSessions.filter((f) => f.id !== session.id) }))
        notifyError(err)
      })
  },

  updateSettings: (patch) => {
    const prev = get().settings
    const next = normalizeSettings({ ...prev, ...patch }, get().modes)
    set({ settings: next })
    log.info('settings updated locally', { changes: patch })
    void api.put<Settings>('/settings', next).catch((err) => {
      set({ settings: prev })
      notifyError(err)
    })
  },

  addMode: async (name) => {
    const mode: Mode = { id: uid(), name: name.trim(), createdAt: new Date().toISOString() }
    set((s) => ({ modes: [...s.modes, mode] }))
    try {
      const created = await api.post<Mode>('/modes', mode)
      if (!created?.id) return null
      set((s) => ({ modes: s.modes.map((m) => (m.id === mode.id ? created : m)) }))
      return created
    } catch (err) {
      set((s) => ({ modes: s.modes.filter((m) => m.id !== mode.id) }))
      notifyError(err)
      return null
    }
  },

  renameMode: async (id, name) => {
    const prev = get().modes.find((m) => m.id === id)
    if (!prev) return false
    const trimmed = name.trim()
    set((s) => ({ modes: s.modes.map((m) => (m.id === id ? { ...m, name: trimmed } : m)) }))
    try {
      const updated = await api.patch<Mode>(`/modes/${id}`, { name: trimmed })
      if (updated?.id) set((s) => ({ modes: s.modes.map((m) => (m.id === id ? updated : m)) }))
      return true
    } catch (err) {
      set((s) => ({ modes: s.modes.map((m) => (m.id === id ? prev : m)) }))
      notifyError(err)
      return false
    }
  },

  removeMode: async (id) => {
    const prevModes = get().modes
    const prevLessons = get().lessons
    const prevSettings = get().settings
    set((s) => ({
      modes: s.modes.filter((m) => m.id !== id),
      lessons: s.lessons.filter((l) => l.modeId !== id),
      settings: s.settings.activeModeId === id ? { ...s.settings, activeModeId: null } : s.settings,
    }))
    try {
      await api.delete(`/modes/${id}`)
      return true
    } catch (err) {
      set({ modes: prevModes, lessons: prevLessons, settings: prevSettings })
      notifyError(err)
      return false
    }
  },

  setActiveMode: (id) => {
    get().updateSettings({ activeModeId: id })
  },

  submitGameRecord: async (game, difficulty, value) => {
    try {
      log.info('submitting game record', { game, difficulty, value })
      const { isRecord } = await api.put<{ isRecord: boolean }>('/game-records', { game, difficulty, value })
      if (isRecord) {
        set((s) => ({
          gameRecords: { ...s.gameRecords, [game]: { ...s.gameRecords[game], [difficulty]: value } },
        }))
      }
      return isRecord
    } catch (err) {
      notifyError(err)
      return false
    }
  },

  hydrate: (state) => set({ ...normalizeState(state) }),
  resetLocal: () => set({ ...EMPTY_STATE }),
}))
