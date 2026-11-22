import { useState } from 'react'
import Modal from '../ui/Modal'
import Input from '../ui/Input'
import Button from '../ui/Button'
import { useStore } from '../../store/useStore'
import { pluralRu } from '../../lib/date'
import { modeName, validateModeName } from '../../lib/modes'

export default function ModesModal({ onClose }: { onClose: () => void }) {
  const modes = useStore((s) => s.modes)
  const lessons = useStore((s) => s.lessons)
  const addMode = useStore((s) => s.addMode)
  const renameMode = useStore((s) => s.renameMode)
  const removeMode = useStore((s) => s.removeMode)
  const setActiveMode = useStore((s) => s.setActiveMode)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')

  const countFor = (id: string) => lessons.filter((l) => l.modeId === id).length

  const localError = (value: string): string => {
    const base = validateModeName(value)
    if (base) return base
    const trimmed = value.trim().toLowerCase()
    if (modes.some((m) => m.name.toLowerCase() === trimmed)) return 'Режим с таким названием уже есть'
    return ''
  }

  const handleCreate = async () => {
    const problem = localError(name)
    if (problem) {
      setError(problem)
      return
    }
    const created = await addMode(name.trim())
    if (!created) return
    setName('')
    setError('')
    setActiveMode(created.id)
  }

  const startRename = (id: string, current: string) => {
    setEditingId(id)
    setEditName(current)
  }

  const submitRename = async () => {
    if (!editingId) return
    const problem = validateModeName(editName)
    if (problem) {
      setError(problem)
      return
    }
    const ok = await renameMode(editingId, editName.trim())
    if (ok) {
      setEditingId(null)
      setError('')
    }
  }

  const handleDelete = async (id: string) => {
    const count = countFor(id)
    const plural = pluralRu(count, 'событие', 'события', 'событий')
    const label = modeName(modes, id)
    if (!window.confirm(`Удалить режим «${label}»? Все его события (${count} ${plural}) будут удалены безвозвратно.`)) return
    await removeMode(id)
  }

  return (
    <Modal open title="Режимы" onClose={onClose}>
      <div className="space-y-4">
        <div className="flex items-end gap-2">
          <div className="flex-1">
            <Input
              label="Название режима"
              value={name}
              onChange={(e) => { setName(e.target.value); setError('') }}
            />
          </div>
          <Button onClick={handleCreate}>Создать</Button>
        </div>
        {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
        <ul className="divide-y divide-gray-200 dark:divide-gray-700">
          {modes.map((mode) => {
            const count = countFor(mode.id)
            return (
              <li key={mode.id} className="flex flex-wrap items-center gap-2 py-2">
                {editingId === mode.id ? (
                  <>
                    <Input aria-label="Новое название" value={editName} onChange={(e) => setEditName(e.target.value)} />
                    <Button onClick={submitRename}>Сохранить</Button>
                    <Button variant="secondary" onClick={() => { setEditingId(null); setError('') }}>Отмена</Button>
                  </>
                ) : (
                  <>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-gray-900 dark:text-gray-100">{mode.name}</p>
                      <p className="text-xs text-gray-500 dark:text-gray-400">
                        {count} {pluralRu(count, 'событие', 'события', 'событий')}
                      </p>
                    </div>
                    <Button variant="secondary" onClick={() => startRename(mode.id, mode.name)}>Переименовать</Button>
                    <div>
                      <Button
                        variant="danger"
                        disabled={modes.length <= 1}
                        onClick={() => void handleDelete(mode.id)}
                      >
                        Удалить
                      </Button>
                      {modes.length <= 1 && (
                        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Нельзя удалить последний режим</p>
                      )}
                    </div>
                  </>
                )}
              </li>
            )
          })}
        </ul>
      </div>
    </Modal>
  )
}
