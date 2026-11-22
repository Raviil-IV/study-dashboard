import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import LessonForm from './LessonForm'

const modes = [
  { id: 'm1', name: 'Основной', createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'm2', name: 'Учёба', createdAt: '2026-01-02T00:00:00.000Z' },
]
const baseProps = {
  initial: undefined,
  modes,
  defaultModeId: 'm1',
  onSubmit: () => {},
  onCancel: () => {},
}

describe('LessonForm', () => {
  it('shows no delete button when onDelete is not provided', () => {
    render(<LessonForm {...baseProps} />)
    expect(screen.queryByRole('button', { name: 'Удалить' })).not.toBeInTheDocument()
  })

  it('shows the delete button and fires onDelete when editing', async () => {
    const user = userEvent.setup()
    const onDelete = vi.fn()
    render(<LessonForm {...baseProps} onDelete={onDelete} />)
    await user.click(screen.getByRole('button', { name: 'Удалить' }))
    expect(onDelete).toHaveBeenCalledTimes(1)
  })

  it('does not constrain the one-off date input to future dates', async () => {
    const user = userEvent.setup()
    render(<LessonForm {...baseProps} />)
    await user.click(screen.getByRole('radio', { name: 'На конкретную дату' }))
    expect(screen.getByLabelText('Дата')).not.toHaveAttribute('min')
  })

  it('saves a one-off lesson with a past date', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()
    render(<LessonForm {...baseProps} onSubmit={onSubmit} />)
    await user.click(screen.getByRole('radio', { name: 'На конкретную дату' }))
    await user.type(screen.getByLabelText('Название'), 'История')
    fireEvent.change(screen.getByLabelText('Дата'), { target: { value: '2020-03-15' } })
    await user.click(screen.getByRole('button', { name: 'Сохранить' }))
    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      title: 'История',
      type: 'once',
      date: '2020-03-15',
      weekday: 0, // 2020-03-15 was a Sunday, parsed locally
    })
  })

  it('hides the time inputs when the whole-day checkbox is on', async () => {
    const user = userEvent.setup()
    render(<LessonForm {...baseProps} />)
    expect(screen.getByLabelText('Начало')).toBeInTheDocument()
    await user.click(screen.getByLabelText('Весь день'))
    expect(screen.queryByLabelText('Начало')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Конец')).not.toBeInTheDocument()
  })

  it('falls back to the first mode when no default is given', () => {
    render(<LessonForm {...baseProps} defaultModeId={null} />)
    expect(screen.getByLabelText('Режим')).toHaveValue('m1')
  })

  it('defaults to the provided mode and submits it', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()
    render(<LessonForm {...baseProps} defaultModeId="m2" onSubmit={onSubmit} />)
    expect(screen.getByLabelText('Режим')).toHaveValue('m2')
    await user.type(screen.getByLabelText('Название'), 'Физика')
    await user.click(screen.getByRole('button', { name: 'Сохранить' }))
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ modeId: 'm2' })
  })

  it('lets the user switch the mode of an existing event', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()
    const initial = {
      id: 'l1', title: 'Пара', type: 'weekly' as const, weekday: 1,
      startTime: '09:00', endTime: '10:30', modeId: 'm1',
    }
    render(<LessonForm {...baseProps} modes={modes} initial={initial} onSubmit={onSubmit} />)
    await user.selectOptions(screen.getByLabelText('Режим'), 'm2')
    await user.click(screen.getByRole('button', { name: 'Сохранить' }))
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ modeId: 'm2' })
  })

  it('submits an all-day event with the sentinel times', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()
    render(<LessonForm {...baseProps} onSubmit={onSubmit} />)
    await user.type(screen.getByLabelText('Название'), 'Конференция')
    await user.click(screen.getByLabelText('Весь день'))
    await user.click(screen.getByRole('button', { name: 'Сохранить' }))
    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      title: 'Конференция',
      allDay: true,
      startTime: '00:00',
      endTime: '23:59',
    })
  })
})
