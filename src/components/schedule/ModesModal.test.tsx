import { describe, expect, it, beforeEach, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ModesModal from './ModesModal'
import { useStore } from '../../store/useStore'

const { addModeMock, renameModeMock, removeModeMock, setActiveModeMock } = vi.hoisted(() => ({
  addModeMock: vi.fn(),
  renameModeMock: vi.fn(),
  removeModeMock: vi.fn(),
  setActiveModeMock: vi.fn(),
}))

const MODE = { id: 'm1', name: 'Основной', createdAt: '2026-01-01T00:00:00.000Z' }

beforeEach(() => {
  vi.clearAllMocks()
  useStore.setState({
    modes: [MODE],
    lessons: [],
    settings: { theme: 'system', pomodoroWorkMinutes: 25, pomodoroShortBreakMinutes: 5, pomodoroLongBreakMinutes: 15, activeModeId: null },
    addMode: addModeMock,
    renameMode: renameModeMock,
    removeMode: removeModeMock,
    setActiveMode: setActiveModeMock,
  })
})

describe('ModesModal', () => {
  it('creates a mode, activates it and clears the input', async () => {
    const user = userEvent.setup()
    addModeMock.mockResolvedValue({ id: 'm2', name: 'Учёба', createdAt: '2026-01-02T00:00:00.000Z' })
    render(<ModesModal onClose={() => {}} />)
    await user.type(screen.getByLabelText('Название режима'), 'Учёба')
    await user.click(screen.getByRole('button', { name: 'Создать' }))
    expect(addModeMock).toHaveBeenCalledWith('Учёба')
    expect(setActiveModeMock).toHaveBeenCalledWith('m2')
    expect(screen.getByLabelText('Название режима')).toHaveValue('')
  })

  it('validates the name locally', async () => {
    const user = userEvent.setup()
    render(<ModesModal onClose={() => {}} />)
    await user.type(screen.getByLabelText('Название режима'), 'общий')
    await user.click(screen.getByRole('button', { name: 'Создать' }))
    expect(screen.getByText('Это название зарезервировано')).toBeInTheDocument()
    expect(addModeMock).not.toHaveBeenCalled()
  })

  it('renames a mode inline', async () => {
    const user = userEvent.setup()
    renameModeMock.mockResolvedValue(true)
    render(<ModesModal onClose={() => {}} />)
    await user.click(screen.getByRole('button', { name: 'Переименовать' }))
    const input = screen.getByLabelText('Новое название')
    await user.clear(input)
    await user.type(input, 'Учёба')
    await user.click(screen.getByRole('button', { name: 'Сохранить' }))
    expect(renameModeMock).toHaveBeenCalledWith('m1', 'Учёба')
  })

  it('deletes a mode after confirming and mentions its events', async () => {
    const user = userEvent.setup()
    useStore.setState({
      modes: [MODE, { id: 'm2', name: 'Учёба', createdAt: '2026-01-02T00:00:00.000Z' }],
      lessons: [{ id: 'l1', title: 'Пара', type: 'weekly', weekday: 1, startTime: '09:00', endTime: '10:30', modeId: 'm2' }],
    })
    removeModeMock.mockResolvedValue(true)
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(<ModesModal onClose={() => {}} />)
    const row = screen.getByText('Учёба').closest('li') as HTMLElement
    await user.click(within(row).getByRole('button', { name: 'Удалить' }))
    expect(confirm).toHaveBeenCalledWith('Удалить режим «Учёба»? Все его события (1 событие) будут удалены безвозвратно.')
    expect(removeModeMock).toHaveBeenCalledWith('m2')
  })

  it('disables deletion of the last mode', () => {
    render(<ModesModal onClose={() => {}} />)
    expect(screen.getByRole('button', { name: 'Удалить' })).toBeDisabled()
    expect(screen.getByText('Нельзя удалить последний режим')).toBeInTheDocument()
  })
})
