import { useCallback, useEffect, useState } from 'react'
import { useStore } from '../store/useStore'
import type { Lesson, RanepaImportStatus } from '../types'
import { nextLesson, pluralRu, lessonTimeLabel, toISODate } from '../lib/date'
import { lessonsForMode, resolveActiveModeId } from '../lib/modes'
import { api } from '../lib/api'
import { useToast } from '../lib/toast'
import PageHeader from '../components/ui/PageHeader'
import Tabs from '../components/ui/Tabs'
import Button from '../components/ui/Button'
import Select from '../components/ui/Select'
import Modal from '../components/ui/Modal'
import DayView from '../components/schedule/DayView'
import WeekView from '../components/schedule/WeekView'
import MonthView from '../components/schedule/MonthView'
import LessonForm, { type LessonFormValues } from '../components/schedule/LessonForm'
import RanepaImportModal from '../components/schedule/RanepaImportModal'
import ModesModal from '../components/schedule/ModesModal'

const DAY_MS = 24 * 60 * 60 * 1000

export default function SchedulePage() {
  const lessons = useStore((s) => s.lessons)
  const addLesson = useStore((s) => s.addLesson)
  const updateLesson = useStore((s) => s.updateLesson)
  const removeLesson = useStore((s) => s.removeLesson)
  const applyRanepaImport = useStore((s) => s.applyRanepaImport)
  const removeRanepaImports = useStore((s) => s.removeRanepaImports)
  const modes = useStore((s) => s.modes)
  const settings = useStore((s) => s.settings)
  const setActiveMode = useStore((s) => s.setActiveMode)
  const [view, setView] = useState<'day' | 'week' | 'month'>('day')
  const [modalOpen, setModalOpen] = useState(false)
  const [newDate, setNewDate] = useState<string | undefined>()
  const [editing, setEditing] = useState<Lesson | undefined>()
  const [importOpen, setImportOpen] = useState(false)
  const [modesOpen, setModesOpen] = useState(false)
  const [ranepaImports, setRanepaImports] = useState<RanepaImportStatus[]>([])

  const activeModeId = resolveActiveModeId(modes, settings.activeModeId)
  const visibleLessons = lessonsForMode(lessons, activeModeId)
  const modeImports = activeModeId ? ranepaImports.filter((imp) => imp.modeId === activeModeId) : []
  const next = nextLesson(visibleLessons)

  const loadRanepaStatus = useCallback(async (): Promise<RanepaImportStatus[]> => {
    try {
      const res = await api.get<{ imports: RanepaImportStatus[] }>('/ranepa/status')
      if (!res) return []
      setRanepaImports(res.imports ?? [])
      return res.imports ?? []
    } catch {
      return []
    }
  }, [])

  // Автообновление: при открытии страницы тихо перечитываем источники,
  // с которыми не синхронизировались больше 24 часов
  useEffect(() => {
    let cancelled = false
    void (async () => {
      const imports = await loadRanepaStatus()
      if (cancelled) return
      const stale = imports.filter((imp) => Date.now() - new Date(imp.syncedAt).getTime() > DAY_MS)
      const targets = activeModeId ? stale.filter((imp) => imp.modeId === activeModeId) : stale
      let total = 0
      for (const imp of targets) {
        try {
          const result = await api.post<{ groupName: string; count: number; lessons: Lesson[] }>('/ranepa/import', {
            url: imp.url,
            modeId: imp.modeId,
            ...(imp.groups?.length > 0 && { groups: imp.groups }),
          })
          if (cancelled) return
          if (result) {
            applyRanepaImport(imp.url, imp.modeId, result.lessons)
            total += result.count
          }
        } catch {
          // автообновление не должно шуметь тостами об ошибках
        }
      }
      if (!cancelled && total > 0) {
        useToast.getState().show(`Расписание обновлено: ${total} ${pluralRu(total, 'занятие', 'занятия', 'занятий')}`)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [loadRanepaStatus, applyRanepaImport, activeModeId])

  const openAdd = () => {
    setEditing(undefined)
    setNewDate(undefined)
    setModalOpen(true)
  }
  const openAddOnDate = (date: Date) => {
    setEditing(undefined)
    setNewDate(toISODate(date))
    setModalOpen(true)
  }
  const openEdit = (lesson: Lesson) => {
    setEditing(lesson)
    setNewDate(undefined)
    setModalOpen(true)
  }
  const handleSubmit = (values: LessonFormValues) => {
    const lesson = { ...values, date: values.date || undefined }
    if (editing) {
      updateLesson(editing.id, lesson)
    } else {
      addLesson(lesson)
    }
    setModalOpen(false)
  }
  const handleDelete = (id: string) => {
    if (window.confirm('Удалить событие?')) {
      removeLesson(id)
      setModalOpen(false)
    }
  }
  const handleImported = (url: string, imported: Lesson[]) => {
    if (!activeModeId) return
    applyRanepaImport(url, activeModeId, imported)
    setImportOpen(false)
    useToast.getState().show(`Импортировано занятий: ${imported.length}`)
    void loadRanepaStatus()
  }

  const handleDeleteImport = () => {
    if (!activeModeId) return
    if (window.confirm('Удалить импортированное расписание? Ручные занятия останутся.')) {
      removeRanepaImports(activeModeId)
      setRanepaImports((prev) => prev.filter((imp) => imp.modeId !== activeModeId))
      useToast.getState().show('Импортированное расписание удалено')
    }
  }

  return (
    <div>
      <PageHeader
        title="Расписание"
        subtitle={next ? `Следующее событие: ${next.title} · ${lessonTimeLabel(next)}` : 'Событий пока нет'}
        action={
          <>
            {activeModeId !== null && (
              <>
                {modeImports.length > 0 && (
                  <Button variant="subtleDanger" onClick={handleDeleteImport}>
                    Удалить импорт
                  </Button>
                )}
                <Button variant="secondary" onClick={() => setImportOpen(true)}>
                  {modeImports.length > 0 ? 'Обновить из РАНХиГС' : 'Импорт из РАНХиГС'}
                </Button>
              </>
            )}
            <Button variant="subtle" onClick={openAdd}>Добавить событие</Button>
          </>
        }
      />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Tabs
          tabs={[
            { value: 'day', label: 'День' },
            { value: 'week', label: 'Неделя' },
            { value: 'month', label: 'Месяц' },
          ]}
          value={view}
          onChange={(v) => setView(v as 'day' | 'week' | 'month')}
        />
        <div className="flex items-center gap-2">
          <Select aria-label="Режим" value={activeModeId ?? ''} onChange={(e) => setActiveMode(e.target.value || null)}>
            <option value="">Общий</option>
            {modes.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </Select>
          <Button variant="secondary" onClick={() => setModesOpen(true)}>Режимы</Button>
        </div>
      </div>
      {view === 'day' ? (
        <DayView lessons={visibleLessons} date={new Date()} onEdit={openEdit} />
      ) : view === 'week' ? (
        <WeekView lessons={visibleLessons} onEdit={openEdit} />
      ) : (
        <MonthView lessons={visibleLessons} onEdit={openEdit} onAdd={openAddOnDate} />
      )}
      <Modal open={modalOpen} title={editing ? 'Редактировать событие' : 'Новое событие'} onClose={() => setModalOpen(false)}>
        <LessonForm
          key={editing?.id ?? newDate ?? 'new'}
          initial={editing}
          initialDate={newDate}
          modes={modes}
          defaultModeId={activeModeId ?? modes[0]?.id ?? null}
          onSubmit={handleSubmit}
          onCancel={() => setModalOpen(false)}
          onDelete={editing ? () => handleDelete(editing.id) : undefined}
        />
      </Modal>
      {importOpen && activeModeId && (
        <RanepaImportModal
          modeId={activeModeId}
          existing={modeImports[0] ?? null}
          onClose={() => setImportOpen(false)}
          onImported={handleImported}
        />
      )}
      {modesOpen && <ModesModal onClose={() => setModesOpen(false)} />}
    </div>
  )
}
