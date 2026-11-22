import { describe, expect, it, beforeEach, vi } from 'vitest'
import { useStore } from './useStore'
import type { Deadline, FocusSession, Lesson, Note, Task } from '../types'

const { postMock, patchMock, deleteMock, putMock } = vi.hoisted(() => ({
  postMock: vi.fn(),
  patchMock: vi.fn(),
  deleteMock: vi.fn(),
  putMock: vi.fn(),
}))

vi.mock('../lib/api', () => ({
  api: { get: vi.fn(), post: postMock, patch: patchMock, put: putMock, delete: deleteMock },
}))
vi.mock('../lib/toast', () => ({ notifyError: vi.fn(), useToast: { getState: () => ({ show: vi.fn() }) } }))

const MODE = { id: 'm1', name: 'Основной', createdAt: '2026-01-01T00:00:00.000Z' }

beforeEach(() => {
  vi.clearAllMocks()
  useStore.setState({
    lessons: [],
    tasks: [],
    deadlines: [],
    notes: [],
    focusSessions: [],
    modes: [],
    settings: { theme: 'system', pomodoroWorkMinutes: 25, pomodoroShortBreakMinutes: 5, pomodoroLongBreakMinutes: 15, activeModeId: null },
    gameRecords: { memory: {}, snake: {}, minesweeper: {} },
  })
})

describe('useStore', () => {
  it('adds a task optimistically and posts it to the server', () => {
    postMock.mockResolvedValue({} as Task)
    useStore.getState().addTask({ title: 'Решить 5 задач', priority: 'medium', status: 'todo' })
    expect(useStore.getState().tasks).toHaveLength(1)
    expect(useStore.getState().tasks[0].title).toBe('Решить 5 задач')
    expect(postMock).toHaveBeenCalledWith('/tasks', expect.objectContaining({ title: 'Решить 5 задач' }))
  })

  it('rolls back an optimistic add when the server rejects', async () => {
    postMock.mockRejectedValue(new Error('Что-то пошло не так'))
    useStore.getState().addTask({ title: 'X', priority: 'low', status: 'todo' })
    expect(useStore.getState().tasks).toHaveLength(1)
    await vi.waitFor(() => expect(useStore.getState().tasks).toHaveLength(0))
  })

  it('toggles a task status and patches the server', () => {
    postMock.mockResolvedValue({} as Task)
    patchMock.mockResolvedValue({} as Task)
    useStore.getState().addTask({ title: 'Прочитать параграф', priority: 'low', status: 'todo' })
    const id = useStore.getState().tasks[0].id
    useStore.getState().toggleTask(id)
    expect(useStore.getState().tasks[0].status).toBe('done')
    expect(useStore.getState().tasks[0].completedAt).toBeTruthy()
    expect(patchMock).toHaveBeenCalledWith(`/tasks/${id}`, expect.objectContaining({ status: 'done' }))
  })

  it('un-completing a task sends completedAt null so the server clears it', () => {
    patchMock.mockResolvedValue({} as Task)
    useStore.setState({
      tasks: [{ id: 't1', title: 'Готово', priority: 'low', status: 'done', createdAt: '2026-09-01T09:00:00.000Z', completedAt: '2026-09-02T10:00:00.000Z' }],
    })
    useStore.getState().toggleTask('t1')
    expect(patchMock).toHaveBeenCalledWith('/tasks/t1', { status: 'todo', completedAt: null })
    expect(useStore.getState().tasks[0].completedAt).toBeNull()
  })

  it('updateTask sets completedAt when the status changes to done', () => {
    patchMock.mockResolvedValue({} as Task)
    useStore.setState({
      tasks: [{ id: 't2', title: 'Задача', priority: 'low', status: 'todo', createdAt: '2026-09-01T09:00:00.000Z' }],
    })
    useStore.getState().updateTask('t2', { status: 'done' })
    const completedAt = useStore.getState().tasks[0].completedAt
    expect(completedAt).toEqual(expect.any(String))
    expect(completedAt).toBe(new Date(completedAt as string).toISOString())
    expect(patchMock).toHaveBeenCalledWith('/tasks/t2', { status: 'done', completedAt })
  })

  it('updateTask clears completedAt when the status changes away from done', () => {
    patchMock.mockResolvedValue({} as Task)
    useStore.setState({
      tasks: [{ id: 't3', title: 'Задача', priority: 'low', status: 'done', createdAt: '2026-09-01T09:00:00.000Z', completedAt: '2026-09-02T10:00:00.000Z' }],
    })
    useStore.getState().updateTask('t3', { status: 'todo' })
    expect(useStore.getState().tasks[0].completedAt).toBeNull()
    expect(patchMock).toHaveBeenCalledWith('/tasks/t3', { status: 'todo', completedAt: null })
  })

  it('updateTask without a status change leaves completedAt untouched', () => {
    patchMock.mockResolvedValue({} as Task)
    useStore.setState({
      tasks: [{ id: 't4', title: 'Задача', priority: 'low', status: 'done', createdAt: '2026-09-01T09:00:00.000Z', completedAt: '2026-09-02T10:00:00.000Z' }],
    })
    useStore.getState().updateTask('t4', { title: 'Новое название' })
    expect(useStore.getState().tasks[0].completedAt).toBe('2026-09-02T10:00:00.000Z')
    expect(patchMock).toHaveBeenCalledWith('/tasks/t4', { title: 'Новое название' })
    expect(patchMock.mock.calls[0][1]).not.toHaveProperty('completedAt')
  })

  it('rolls back an optimistic patch on failure', async () => {
    postMock.mockImplementation(async (_path: string, task: Task) => task)
    useStore.getState().addTask({ title: 'A', priority: 'low', status: 'todo' })
    const id = useStore.getState().tasks[0].id
    await Promise.resolve()
    await Promise.resolve()
    patchMock.mockRejectedValue(new Error('fail'))
    useStore.getState().updateTask(id, { title: 'B' })
    expect(useStore.getState().tasks[0].title).toBe('B')
    await vi.waitFor(() => expect(useStore.getState().tasks[0].title).toBe('A'))
  })

  it('removes a task and calls the server', () => {
    deleteMock.mockResolvedValue(undefined)
    postMock.mockResolvedValue({} as Task)
    useStore.getState().addTask({ title: 'Удалить', priority: 'low', status: 'todo' })
    const id = useStore.getState().tasks[0].id
    useStore.getState().removeTask(id)
    expect(useStore.getState().tasks).toHaveLength(0)
    expect(deleteMock).toHaveBeenCalledWith(`/tasks/${id}`)
  })

  it('hydrate() replaces all collections', () => {
    useStore.getState().hydrate({
      lessons: [],
      tasks: [{ id: 't1', title: 'Из сервера', priority: 'high', status: 'todo', createdAt: '2026-08-01T00:00:00.000Z' }],
      deadlines: [],
      notes: [],
      focusSessions: [],
      settings: { theme: 'dark', pomodoroWorkMinutes: 50, pomodoroShortBreakMinutes: 10, pomodoroLongBreakMinutes: 20, activeModeId: null },
      modes: [],
      gameRecords: { memory: {}, snake: { easy: 5 }, minesweeper: {} },
    })
    expect(useStore.getState().tasks[0].title).toBe('Из сервера')
    expect(useStore.getState().settings.theme).toBe('dark')
  })

  it('submitGameRecord is server-authoritative', async () => {
    putMock.mockResolvedValue({ isRecord: true })
    const isRecord = await useStore.getState().submitGameRecord('memory', 'easy', 12)
    expect(isRecord).toBe(true)
    expect(useStore.getState().gameRecords.memory.easy).toBe(12)
  })

  it('submitGameRecord does not update the store when the server says no', async () => {
    putMock.mockResolvedValue({ isRecord: false })
    const isRecord = await useStore.getState().submitGameRecord('snake', 'medium', 10)
    expect(isRecord).toBe(false)
    expect(useStore.getState().gameRecords.snake.medium).toBeUndefined()
  })

  it('resetLocal() clears all collections', () => {
    postMock.mockResolvedValue({} as Task)
    useStore.getState().addTask({ title: 'X', priority: 'low', status: 'todo' })
    useStore.getState().resetLocal()
    expect(useStore.getState().tasks).toHaveLength(0)
  })

  it('applyRanepaImport replaces imported lessons of the mode and keeps other modes', () => {
    const url = 'https://spb.ranepa.ru/raspisanie/bi-4-24-02-semestr/'
    useStore.setState({
      lessons: [
        { id: 'imp1', modeId: 'm1', title: 'Старая пара', type: 'once', weekday: 5, startTime: '18:30', endTime: '19:50', date: '2026-09-04', sourceUrl: url },
        { id: 'imp2', modeId: 'm2', title: 'Чужая пара', type: 'once', weekday: 5, startTime: '18:30', endTime: '19:50', date: '2026-09-04', sourceUrl: url },
      ],
    })

    useStore.getState().applyRanepaImport(url, 'm1', [
      { id: 'imp3', modeId: 'm1', title: 'Новая пара', type: 'once', weekday: 5, startTime: '18:30', endTime: '19:50', date: '2026-09-04', sourceUrl: url },
    ])

    expect(useStore.getState().lessons.map((l) => l.id).sort()).toEqual(['imp2', 'imp3'])
  })

  it('applyRanepaImport replaces every imported lesson of the mode when the url changes', () => {
    const urlA = 'https://spb.ranepa.ru/raspisanie/bi-4-24-02-semestr/'
    const urlB = 'https://spb.ranepa.ru/raspisanie/bi-4-24-03-04-semestr/'
    useStore.setState({
      lessons: [
        { id: 'old', modeId: 'm1', title: 'Старое расписание', type: 'once', weekday: 5, startTime: '18:30', endTime: '19:50', date: '2026-09-04', sourceUrl: urlA },
        { id: 'other', modeId: 'm2', title: 'Импорт другого режима', type: 'once', weekday: 5, startTime: '18:30', endTime: '19:50', date: '2026-09-04', sourceUrl: urlB },
        { id: 'manual', modeId: 'm1', title: 'Ручное событие', type: 'weekly', weekday: 1, startTime: '09:00', endTime: '10:30' },
      ],
    })

    useStore.getState().applyRanepaImport(urlB, 'm1', [
      { id: 'new', modeId: 'm1', title: 'Новое расписание', type: 'once', weekday: 5, startTime: '18:30', endTime: '19:50', date: '2026-09-04', sourceUrl: urlB },
    ])

    expect(useStore.getState().lessons.map((l) => l.id).sort()).toEqual(['manual', 'new', 'other'])
  })

  it('removeRanepaImports removes only the given mode and calls the server', () => {
    deleteMock.mockResolvedValue(undefined)
    useStore.setState({
      lessons: [
        { id: 'imp1', modeId: 'm1', title: 'Импорт m1', type: 'once', weekday: 5, startTime: '18:30', endTime: '19:50', date: '2026-09-04', sourceUrl: 'https://spb.ranepa.ru/raspisanie/x/' },
        { id: 'imp2', modeId: 'm2', title: 'Импорт m2', type: 'once', weekday: 5, startTime: '18:30', endTime: '19:50', date: '2026-09-04', sourceUrl: 'https://spb.ranepa.ru/raspisanie/y/' },
      ],
    })

    useStore.getState().removeRanepaImports('m1')

    expect(useStore.getState().lessons.map((l) => l.id)).toEqual(['imp2'])
    expect(deleteMock).toHaveBeenCalledWith('/ranepa/import?modeId=m1')
  })

  it('removeRanepaImports rolls back when the server rejects', async () => {
    deleteMock.mockRejectedValue(new Error('fail'))
    useStore.setState({
      lessons: [
        { id: 'imp1', modeId: 'm1', title: 'Импортированная', type: 'once', weekday: 5, startTime: '18:30', endTime: '19:50', date: '2026-09-04', sourceUrl: 'https://spb.ranepa.ru/raspisanie/x/' },
      ],
    })

    useStore.getState().removeRanepaImports('m1')
    expect(useStore.getState().lessons).toHaveLength(0)

    await vi.waitFor(() => expect(useStore.getState().lessons).toHaveLength(1))
  })

  it('adopts the server id for an optimistically added lesson', async () => {
    const created: Lesson = {
      id: '0f5c9c1e-6a3b-4b0a-8c7d-2f9e1a4b6c8d',
      modeId: 'm1',
      title: 'Матанализ',
      type: 'weekly',
      weekday: 1,
      startTime: '09:00',
      endTime: '10:30',
    }
    postMock.mockResolvedValue(created)

    useStore.getState().addLesson({ title: 'Матанализ', type: 'weekly', weekday: 1, startTime: '09:00', endTime: '10:30', modeId: 'm1' })
    const tempId = useStore.getState().lessons[0].id
    expect(tempId).not.toBe(created.id)

    await Promise.resolve()
    await Promise.resolve()

    expect(useStore.getState().lessons).toHaveLength(1)
    expect(useStore.getState().lessons[0].id).toBe(created.id)
    expect(useStore.getState().lessons.some((l) => l.id === tempId)).toBe(false)
  })

  it('adopts the server id for an optimistically added task', async () => {
    const created: Task = {
      id: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
      title: 'Решить 5 задач',
      priority: 'medium',
      status: 'todo',
      createdAt: '2026-09-29T09:00:00.000Z',
    }
    postMock.mockResolvedValue(created)

    useStore.getState().addTask({ title: 'Решить 5 задач', priority: 'medium', status: 'todo' })
    const tempId = useStore.getState().tasks[0].id
    expect(tempId).not.toBe(created.id)

    await Promise.resolve()
    await Promise.resolve()

    expect(useStore.getState().tasks).toHaveLength(1)
    expect(useStore.getState().tasks[0].id).toBe(created.id)
    expect(useStore.getState().tasks.some((t) => t.id === tempId)).toBe(false)
  })

  it('adopts the server id for an optimistically added deadline', async () => {
    const created: Deadline = {
      id: '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e',
      title: 'Экзамен по матанализу',
      type: 'exam',
      date: '2026-12-20',
      createdAt: '2026-09-29T09:00:00.000Z',
    }
    postMock.mockResolvedValue(created)

    useStore.getState().addDeadline({ title: 'Экзамен по матанализу', type: 'exam', date: '2026-12-20' })
    const tempId = useStore.getState().deadlines[0].id
    expect(tempId).not.toBe(created.id)

    await Promise.resolve()
    await Promise.resolve()

    expect(useStore.getState().deadlines).toHaveLength(1)
    expect(useStore.getState().deadlines[0].id).toBe(created.id)
    expect(useStore.getState().deadlines.some((d) => d.id === tempId)).toBe(false)
  })

  it('adopts the server id for an optimistically added note', async () => {
    const created: Note = {
      id: '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f',
      title: 'Конспект',
      content: 'Производные',
      tags: ['матан'],
      pinned: false,
      createdAt: '2026-09-29T09:00:00.000Z',
      updatedAt: '2026-09-29T09:00:00.000Z',
    }
    postMock.mockResolvedValue(created)

    useStore.getState().addNote({ title: 'Конспект', content: 'Производные', tags: ['матан'], pinned: false })
    const tempId = useStore.getState().notes[0].id
    expect(tempId).not.toBe(created.id)

    await Promise.resolve()
    await Promise.resolve()

    expect(useStore.getState().notes).toHaveLength(1)
    expect(useStore.getState().notes[0].id).toBe(created.id)
    expect(useStore.getState().notes.some((n) => n.id === tempId)).toBe(false)
  })

  it('adopts the server id for an optimistically added focus session', async () => {
    const created: FocusSession = {
      id: '4d5e6f7a-8b9c-4d0e-9f1a-2b3c4d5e6f7a',
      startedAt: '2026-09-29T09:00:00.000Z',
      durationMinutes: 25,
      completed: true,
    }
    postMock.mockResolvedValue(created)

    useStore.getState().addFocusSession({ durationMinutes: 25, completed: true })
    const tempId = useStore.getState().focusSessions[0].id
    expect(tempId).not.toBe(created.id)

    await Promise.resolve()
    await Promise.resolve()

    expect(useStore.getState().focusSessions).toHaveLength(1)
    expect(useStore.getState().focusSessions[0].id).toBe(created.id)
    expect(useStore.getState().focusSessions.some((f) => f.id === tempId)).toBe(false)
  })

  it('adds a mode optimistically and adopts the server row', async () => {
    postMock.mockResolvedValue({ ...MODE, id: 'server-id', name: 'Учёба' })
    const created = await useStore.getState().addMode('Учёба')
    expect(created?.id).toBe('server-id')
    expect(useStore.getState().modes.map((m) => m.name)).toContain('Учёба')
    expect(postMock).toHaveBeenCalledWith('/modes', expect.objectContaining({ name: 'Учёба' }))
  })

  it('rolls back an optimistic mode add on failure', async () => {
    postMock.mockRejectedValue(new Error('fail'))
    const created = await useStore.getState().addMode('Учёба')
    expect(created).toBeNull()
    expect(useStore.getState().modes).toHaveLength(0)
  })

  it('renames a mode optimistically and rolls back on failure', async () => {
    useStore.setState({ modes: [MODE] })
    patchMock.mockRejectedValue(new Error('fail'))
    const ok = await useStore.getState().renameMode('m1', 'Учёба')
    expect(ok).toBe(false)
    expect(useStore.getState().modes[0].name).toBe('Основной')
  })

  it('removes a mode with its lessons and clears the active mode', async () => {
    useStore.setState({
      modes: [MODE, { id: 'm2', name: 'Учёба', createdAt: '2026-01-02T00:00:00.000Z' }],
      lessons: [
        { id: 'l1', title: 'Пара', modeId: 'm2', type: 'weekly', weekday: 1, startTime: '09:00', endTime: '10:30' },
        { id: 'l2', title: 'Другая', modeId: 'm1', type: 'weekly', weekday: 2, startTime: '09:00', endTime: '10:30' },
      ],
      settings: { ...useStore.getState().settings, activeModeId: 'm2' },
    })
    deleteMock.mockResolvedValue(undefined)
    const ok = await useStore.getState().removeMode('m2')
    expect(ok).toBe(true)
    expect(useStore.getState().modes.map((m) => m.id)).toEqual(['m1'])
    expect(useStore.getState().lessons.map((l) => l.id)).toEqual(['l2'])
    expect(useStore.getState().settings.activeModeId).toBeNull()
    expect(deleteMock).toHaveBeenCalledWith('/modes/m2')
  })

  it('restores the mode, its lessons and the active mode on a failed delete', async () => {
    useStore.setState({
      modes: [MODE, { id: 'm2', name: 'Учёба', createdAt: '2026-01-02T00:00:00.000Z' }],
      lessons: [{ id: 'l1', title: 'Пара', modeId: 'm2', type: 'weekly', weekday: 1, startTime: '09:00', endTime: '10:30' }],
      settings: { ...useStore.getState().settings, activeModeId: 'm2' },
    })
    deleteMock.mockRejectedValue(new Error('fail'))
    const ok = await useStore.getState().removeMode('m2')
    expect(ok).toBe(false)
    expect(useStore.getState().modes).toHaveLength(2)
    expect(useStore.getState().lessons).toHaveLength(1)
    expect(useStore.getState().settings.activeModeId).toBe('m2')
  })

  it('sanitizes a stale active mode id before saving settings', () => {
    putMock.mockResolvedValue({})
    useStore.setState({ modes: [MODE], settings: { ...useStore.getState().settings, activeModeId: 'gone' } })
    useStore.getState().setActiveMode('gone')
    expect(putMock).toHaveBeenCalledWith('/settings', expect.objectContaining({ activeModeId: null }))
  })

  it('sets a valid active mode', () => {
    putMock.mockResolvedValue({})
    useStore.setState({ modes: [MODE] })
    useStore.getState().setActiveMode('m1')
    expect(useStore.getState().settings.activeModeId).toBe('m1')
    expect(putMock).toHaveBeenCalledWith('/settings', expect.objectContaining({ activeModeId: 'm1' }))
  })
})
