# Режимы в расписании

## Задача

В разделе «Расписание» нужны переключаемые режимы — параллельные календари. Событие принадлежит ровно одному режиму; переключение режима меняет набор событий во всех видах (день/неделя/месяц). Пользователь сам создаёт, переименовывает и удаляет режимы.

Дополнительно на вкладке есть виртуальный режим **«Общий»**, который показывает события всех режимов сразу.

## Границы

Входит:

- новый режим у нового пользователя («Основной»), миграция существующих данных в него;
- CRUD режимов (создание, переименование, удаление) и переключение;
- привязка событий к режиму, включая перенос события между режимами;
- импорт РАНХиГС в разрезе режимов;
- хранение выбранного режима на сервере;
- виртуальный режим «Общий».

Не входит:

- задачи, дедлайны, заметки, фокус — остаются общими для всех режимов;
- изменения дашборда: он, как и раньше, показывает события всех режимов;
- бейджи с названием режима на карточках событий;
- drag-n-drop сортировка режимов, цвета и иконки режимов;
- перенос событий при удалении режима (только удаление вместе с режимом);
- «Все режимы» как отдельная запись в БД.

## Термины

- **Режим** — запись в таблице `modes`, принадлежит пользователю.
- **«Общий»** — виртуальное представление: все события пользователя. В БД отсутствует, переименовать и удалить нельзя. Имя зарезервировано.
- **Активный режим** — выбранный в селекте на странице «Расписание»; его id хранится в `settings.active_mode_id`. `NULL` означает «Общий».

## Модель данных

```ts
export const modes = pgTable(
  'modes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    createdAt: timestamp('created_at', { mode: 'string', withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('modes_user_idx').on(t.userId), uniqueIndex('modes_user_name_idx').on(t.userId, t.name)],
)
```

- `lessons.mode_id` — `uuid NOT NULL`, FK → `modes.id` `ON DELETE CASCADE`, индекс `lessons_mode_idx`.
- `settings.active_mode_id` — `uuid NULL`, FK → `modes.id` `ON DELETE SET NULL`. `NULL` = «Общий». При удалении активного режима значение обнуляется автоматически.
- `ranepa_imports.mode_id` — `uuid NOT NULL`, FK каскадный. Первичный ключ `(user_id, url)` заменяется на `(user_id, mode_id, url)`.

### Правила

- Имя режима: trim, 1–40 символов, уникально у пользователя без учёта регистра (lowercase + trim). «Общий» без учёта регистра зарезервирован. Буквы «ё» и «е» различаются.
- У пользователя всегда есть хотя бы один реальный режим. Гарантируют регистрация, миграция и запрет удаления последнего режима. «Общий» в подсчёте не участвует.
- Событие принадлежит ровно одному режиму; `NULL`/отсутствие `mode_id` допустимо только на входе legacy-клиента (см. «Совместимость»).
- Порядок в UI: «Общий» первым, реальные режимы — по `created_at`.
- Новый пользователь создаётся с режимом «Основной»; активный режим после регистрации — «Общий» (`NULL`), визуально совпадает с «Основным», пока режим один.

## Миграция

`drizzle-kit generate` создаёт структуру, SQL дополняется backfill-шагами вручную. Порядок:

```sql
-- 1. Таблица режимов
CREATE TABLE "modes" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "name" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE "modes" ADD CONSTRAINT "modes_user_id_users_id_fk"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade ON UPDATE no action;
CREATE INDEX "modes_user_idx" ON "modes" ("user_id");
CREATE UNIQUE INDEX "modes_user_name_idx" ON "modes" ("user_id","name");

-- 2. Режим по умолчанию каждому существующему пользователю
INSERT INTO "modes" ("user_id", "name") SELECT "id", 'Основной' FROM "users";

-- 3. События
ALTER TABLE "lessons" ADD COLUMN "mode_id" uuid;
UPDATE "lessons" SET "mode_id" = (
  SELECT m."id" FROM "modes" m
  WHERE m."user_id" = "lessons"."user_id"
  ORDER BY m."created_at" LIMIT 1
);
ALTER TABLE "lessons" ALTER COLUMN "mode_id" SET NOT NULL;
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_mode_id_modes_id_fk"
  FOREIGN KEY ("mode_id") REFERENCES "modes"("id") ON DELETE cascade ON UPDATE no action;
CREATE INDEX "lessons_mode_idx" ON "lessons" ("mode_id");

-- 4. Активный режим
ALTER TABLE "settings" ADD COLUMN "active_mode_id" uuid;
ALTER TABLE "settings" ADD CONSTRAINT "settings_active_mode_id_modes_id_fk"
  FOREIGN KEY ("active_mode_id") REFERENCES "modes"("id") ON DELETE set null ON UPDATE no action;

-- 5. Импорты
ALTER TABLE "ranepa_imports" ADD COLUMN "mode_id" uuid;
UPDATE "ranepa_imports" SET "mode_id" = (
  SELECT m."id" FROM "modes" m
  WHERE m."user_id" = "ranepa_imports"."user_id"
  ORDER BY m."created_at" LIMIT 1
);
ALTER TABLE "ranepa_imports" ALTER COLUMN "mode_id" SET NOT NULL;
ALTER TABLE "ranepa_imports" DROP CONSTRAINT "ranepa_imports_user_id_url_pk";
ALTER TABLE "ranepa_imports" ADD CONSTRAINT "ranepa_imports_user_id_mode_id_url_pk"
  PRIMARY KEY ("user_id","mode_id","url");
ALTER TABLE "ranepa_imports" ADD CONSTRAINT "ranepa_imports_mode_id_modes_id_fk"
  FOREIGN KEY ("mode_id") REFERENCES "modes"("id") ON DELETE cascade ON UPDATE no action;
```

Точные имена констрейнтов берутся из сгенерированной миграции. Регистрация (`authRouter.post('/register')`) создаёт пользователя, запись в `visits` и режим «Основной» в одной транзакции.

## API

### Изменения существующих эндпоинтов

| Эндпоинт | Изменение |
| --- | --- |
| `GET /api/state` | Добавляется `modes: Mode[]` (по `createdAt`); в `settings` — `activeModeId: string \| null`; события приходят с `modeId` |
| `POST /api/lessons` | Принимает `modeId`; при отсутствии подставляет самый старый режим пользователя (совместимость). Чужой режим → `400 INVALID_MODE` |
| `PATCH /api/lessons/:id` | Принимает `modeId` → перенос события в другой режим, с той же проверкой владения |
| `PUT /api/settings` | Принимает `activeModeId: uuid \| null`; чужой режим → `400 INVALID_MODE` |
| `POST /api/ranepa/import` | Обязательный `modeId`; заменяет импорт только этого режима; строки получают `modeId`; upsert по `(userId, modeId, url)` |
| `DELETE /api/ranepa/import?modeId=` | Удаляет импорт указанного режима |
| `GET /api/ranepa/status` | Отдаёт импорты всех режимов, у каждого есть `modeId`; клиент фильтрует |

### Новый роутер `/api/modes`

| Метод | Тело | Ответ |
| --- | --- | --- |
| `POST /api/modes` | `{ id?, name }` | `201` + запись |
| `PATCH /api/modes/:id` | `{ name }` | `200` + запись |
| `DELETE /api/modes/:id` | — | `204`; события и импорты удаляются каскадом; активный режим обнуляется через FK |

Клиентский `id` принимается, если это валидный UUID (как у остальных сущностей — для оптимистичного UI).

### Ошибки

| Код | Когда |
| --- | --- |
| `409 LAST_MODE` | удаление последнего реального режима |
| `409 MODE_NAME_TAKEN` | имя занято (без учёта регистра) |
| `400 RESERVED_MODE_NAME` | имя «Общий» |
| `404 NOT_FOUND` | режим не найден или принадлежит другому пользователю |
| `400 INVALID_MODE` | `modeId` события/настроек не принадлежит пользователю |

### Валидация владения режимом

FK не защищает от ссылки на чужой режим, поэтому владение проверяется в приложении. В `createEntityRouter` добавляется необязательный хук `beforeWrite(userId, data)`; для `lessons` он вызывает `assertOwnMode(userId, modeId)` при создании и при `PATCH` с `modeId`. Остальные сущности хук не используют.

## Фронтенд: состояние

### Типы

```ts
export interface Mode { id: string; name: string; createdAt: string }

export interface Lesson { /* … */ modeId: string }

export interface Settings { /* … */ activeModeId: string | null }

export interface RanepaImportStatus { /* … */ modeId: string }
```

### Стор (`src/store/useStore.ts`)

`ServerState` получает `modes: Mode[]`; `EMPTY_STATE` — `modes: []`, `settings.activeModeId: null`. Действия по образцу существующих (оптимистично + откат + `notifyError`):

| Действие | Поведение |
| --- | --- |
| `addMode(name)` | temp-id через `uid()`, вставка в конец, `POST /modes`, замена на ответ; ошибка — удалить |
| `renameMode(id, name)` | сразу меняем имя, `PATCH /modes/:id`; ошибка — вернуть прежнее |
| `removeMode(id)` | убираем режим и его события локально; если он был активным — `settings.activeModeId = null`; `DELETE /modes/:id`; ошибка — восстановить режим, события и прежний `activeModeId` |
| `setActiveMode(id \| null)` | `updateSettings({ activeModeId: id })` |

`updateSettings` перед отправкой санитизирует `activeModeId`: если режима нет в `modes`, отправляет `null` (режим мог быть удалён на другом устройстве).

Подписка на кэш в `useAuth.ts` сохраняет и `modes`.

### Регистрация

`useAuth.register` сейчас не загружает `/state` (в отличие от `login`), поэтому после регистрации стор пуст. С режимами это ломает создание первого события: в форме нечего выбрать. Поэтому `register` после успешного ответа делает `GET /state`, гидрирует стор и пишет кэш — так же, как `login`.

### Нормализация старого кэша

В `hydrate` применяется чистая функция `normalizeState()` (`src/lib/normalizeState.ts`):

- нет `modes` или массив пуст → синтезируется `{ id: 'local-default', name: 'Основной', createdAt: now }`;
- событиям без `modeId` проставляется `local-default`;
- отсутствующий `settings.activeModeId` → `null`.

При первом успешном `/state` синтетика заменяется настоящими данными.

### Хелперы (`src/lib/modes.ts`)

- `resolveActiveModeId(modes, activeModeId): string | null` — неизвестный или пустой id → `null` («Общий»).
- `lessonsForMode(lessons, modeId): Lesson[]` — `null` → все события, иначе фильтр по `modeId`.
- `modeName(modes, id)` — для текстов подтверждения.

## Интерфейс

### Страница «Расписание»

Под заголовком — строка, которая на узких экранах переносится:

```tsx
<div className="mb-4 flex flex-wrap items-center justify-between gap-3">
  <Tabs … />                                  {/* День / Неделя / Месяц */}
  <div className="flex items-center gap-2">
    <Select aria-label="Режим" value={activeModeId ?? ''} onChange={…}>
      <option value="">Общий</option>
      {modes.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
    </Select>
    <Button variant="secondary" onClick={() => setModesOpen(true)}>Режимы</Button>
  </div>
</div>
```

- Активный режим — `resolveActiveModeId(modes, settings.activeModeId)`.
- Смена значения → `setActiveMode(value || null)`.
- Подзаголовок «Следующее событие: …» считается по отфильтрованным событиям.
- Все виды получают `lessonsForMode(lessons, activeModeId)`.
- «Импорт из РАНХиГС» / «Обновить из РАНХиГС» / «Удалить импорт» показываются только при выбранном конкретном режиме; в «Общем» их нет. «Добавить событие» — всегда.
- Автосинк: конкретный режим → его устаревший импорт; «Общий» → все устаревшие последовательно, один агрегированный тост.
- Статусы импорта загружаются одним `GET /ranepa/status`; в модалку передаётся запись активного режима.

### Форма события (`LessonForm`)

- Новый проп `modes: Mode[]`; `LessonFormValues` получает `modeId`.
- Первым полем — `Select label="Режим"` только с реальными режимами.
- Дефолт: редактирование — `initial.modeId`; создание — активный режим, а в «Общем» — первый реальный.
- При редактировании события из «Общего» селект показывает его режим, смена переносит событие.

### Модалка «Режимы» (новый `ModesModal.tsx`)

- `Input` «Название режима» + `Button` «Создать». Локальные проверки (пусто, > 40, занято, «Общий») — под полем; серверные ошибки — тостом.
- Список реальных режимов: название, счётчик «N событий», «Переименовать» (инлайн `Input` + «Сохранить»/«Отмена»), «Удалить».
- «Удалить» у последнего режима задизейблено с подсказкой «Нельзя удалить последний режим»; серверный `409 LAST_MODE` — страховка.
- Подтверждение: `Удалить режим «Учёба»? Все его события (12) будут удалены безвозвратно.`
- После создания режим сразу становится активным.
- Удаление активного режима → выбор «Общий».

## Импорт

- `RanepaImportModal` получает `modeId`; запросы импорта и удаления передают его.
- `existing` — статус импорта этого режима; удаление импорта per-mode.
- Старый клиент без `modeId` в импорте → сервер использует режим по умолчанию.

## Крайние случаи

| Случай | Поведение |
| --- | --- |
| Активный режим удалён на другом устройстве | резолвер даёт `null` → «Общий»; `updateSettings` отправляет `null`, чтобы не было 400 |
| Удаление активного режима | локально и на сервере `active_mode_id = NULL` |
| Удаление последнего режима | кнопка задизейблена; сервер `409 LAST_MODE` |
| Имена без учёта регистра, «ё» ≠ «е» | «Учёба» = «учёба», но «Учёба» ≠ «Учеба» |
| Переименование в своё имя другим регистром | разрешено |
| Гонка с чужим удалением | `404` → тост и откат |
| Офлайн-создание/удаление | откат, как у остальных сущностей |
| Импорт в удалённый/чужой режим | `404` до запроса на сайт РАНХиГС |
| Нет строки `settings` | `/state` отдаёт `DEFAULT_SETTINGS` с `activeModeId: null` |

## Совместимость

- `modeId` в `lessonSchema` и импорте — опционален на входе: при отсутствии подставляется самый старый режим пользователя.
- `GET /state` для старого клиента содержит лишние поля, которые он игнорирует; дашборд и календарь продолжают показывать все события.
- Старый кэш нормализуется на клиенте (см. «Нормализация»).

## Тесты

**Бэкенд**

- `modes.test.ts` (новый): создание, переименование, дубликат без учёта регистра, «Общий», длина; удаление; `409 LAST_MODE`; чужой режим → 404; каскад событий и импортов; обнуление `settings.active_mode_id`.
- `auth.test.ts`: регистрация создаёт «Основной».
- `entities.test.ts`: создание без `modeId` берёт режим по умолчанию; чужой `modeId` → 400; `PATCH` переносит событие.
- `settings.test.ts`: `activeModeId` валидный / чужой / `null`.
- `ranepa.test.ts`: импорт в режим A не трогает B; удаление импорта только своего режима; `status` содержит `modeId`; импорт в чужой режим → 404.
- `state.test.ts`: в ответе есть `modes` и `activeModeId`.

**Фронтенд**

- `lib/modes.test.ts` — резолвер и фильтр.
- `lib/normalizeState.test.ts` — старый кэш.
- `store/useStore.test.ts` — add/rename/remove с откатом; санитизация `activeModeId`.
- `store/useAuth.test.ts` — `register` гидрирует стор из `/state`.
- `SchedulePage.test.tsx` — «Общий» по умолчанию; переключение фильтрует; импорт скрыт в «Общем»; селект «Режим» в форме; текст подтверждения; дизейбл последнего режима.
- `ModesModal.test.tsx` — создание, переименование, удаление, валидация, дизейбл.
- `LessonForm.test.tsx` — дефолты и отправка `modeId`.
- `RanepaImportModal.test.tsx` — `modeId` уходит в импорт и удаление.
- Обновление фикстур `useStore.setState` в существующих тестах.

## Риски

- Миграция меняет PK `ranepa_imports`; проверка — локальная БД через `docker compose` и backend-тесты.
- `modeId` обязателен в типах фронтенда; все места конструирования `Lesson` (тесты, фикстуры) обновляются.
- E2E `smoke.spec.ts` затрагивает страницу расписания — прогон `npm run e2e` после реализации.
- Down-миграция не пишется: в проекте их нет.
