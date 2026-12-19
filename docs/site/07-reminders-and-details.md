# 07. Напоминания и детали

## 1. Напоминания (`tasks[]`)

### Где в UI

- Главная → «Добавить напоминание…» / FAB «Напоминание» → `/add_task/`.
- Редактирование: `/add_task/#<id>`.
- Выполнение: диалог напоминания → «Отметить выполненным» → `doneTask(id)`.
- Удаление: `delEvent(id, true)`.

### Создание (`/add_task/`)

Поля формы (`#form`):

| Поле | name/id | Описание |
|---|---|---|
| Категория | `#event` | `service` или `other` |
| Вид сервиса | `#type` | Для `service` (обязателен) |
| Название | `#name` | Обязательно |
| Работы и детали | — | `detailes[]` (как в сервисе) |
| Сумма | `#wallet` | Ожидаемая стоимость |
| Место | `#adress` | |
| Комментарий | `#information` | |
| Напомнить на, км | `#probeg` | Целевой пробег (`task_probeg + task_run`) |
| или через, км | `#task_run` | Вычисляется из `#probeg` |
| Одометр на бензине/газе | `#probeg_gasoline`, `#probeg_gas` | Для ГБО/гибрида |
| Моточасы | `#task_hours`, `#task_run_hours` | |
| и/или дата и время | `#date` | Следующее срабатывание (`datetime-local`) |
| Повтор по времени | `#time` (readonly, picker) | `date_time` = `<N><year|month|week|day>` |
| Повтор по пробегу | `#run` | Через сколько км повторить |
| По сожжённому топливу | `#fuel_volume`, `#tank_volume` | Порог по литрам/остатку бака |
| Дата отсчёта | `#task_date` | По умолчанию сегодня |
| Пробег отсчёта | `#task_probeg` | По умолчанию `lastProbeg` |
| Моточасы отсчёта | `#task_hourse` | |

**Пример созданного напоминания (сервис + повтор по пробегу):**

```json
{
  "id": 1734567950000,
  "event": "service",
  "type": "ТО",
  "name": "Замена масла",
  "wallet": "4500",
  "adress": "Автосервис \"Гараж\"",
  "information": "Проверить уровень антифриза",
  "probeg": "130000",
  "run": "9020",
  "date": "2027-06-19T10:00",
  "task_date": "2026-12-19",
  "task_probeg": "120980",
  "done": false,
  "photos": [],
  "photosLink": [],
  "position": [],
  "detailes": []
}
```

**Пример напоминания с повтором по времени (`other`):**

```json
{
  "id": 1734567951000,
  "event": "other",
  "name": "Продление ОСАГО",
  "wallet": "12000",
  "information": "Полис ОСАГО на 2027 год",
  "date": "2027-06-01T09:00",
  "time": "1year",
  "task_date": "2026-12-19",
  "task_probeg": "120980",
  "done": false,
  "photos": [],
  "photosLink": [],
  "position": []
}
```

**Форматы `time`:** `"1year"`, `"2year"`, `"6month"`, `"3month"`, `"2week"`, `"10day"`, `"1day"`. При `0`/пустом — поле не сохраняется.

**Сохранение:** `context[car].tasks.unshift(d)` → `saveData("tasks", d, car)` → `POST set.php`.

```mermaid
sequenceDiagram
  autonumber
  participant U as Пользователь
  participant SPA as SPA (/add_task/)
  participant DB as mycar.mobi/db/set.php
  U->>SPA: Заполнил напоминание
  SPA->>SPA: validateInputs('.validate')
  SPA->>SPA: convertToData('#form') + date_run + time + detailes
  SPA->>SPA: context[car].tasks.unshift(d), addPush(d)
  SPA->>DB: saveData('tasks', d, car) → set.php
  DB-->>SPA: 200
  SPA->>SPA: loadPush() → локальные уведомления (Cordova)
```

### Выполнение (`doneTask`)

```mermaid
flowchart TD
  A["doneTask(id)"] --> B{"Есть time / run / run_hours?"}
  B -->|"нет"| C["done = now<br/>task_probeg = lastProbeg"]
  B -->|"да"| D{"Нужно уточнить дату/пробег?"}
  D -->|"да (диалог)"| E["Поля: пробег3, часы3, дата3"]
  D -->|"нет"| F["task_date = дата<br/>task_probeg = пробег<br/>probeg = task_probeg + run<br/>date = task_date + time<br/>done = false"]
  E --> F
  C --> G["saveData('tasks','',car,id)"]
  F --> G
  G --> H["Диалог: Добавить событие «...»?<br/>[НЕТ] [ДА → /add_<event>/]"]
```

**Пример результата выполнения** (напоминание «Замена масла» с `run: 9020`, выполнено на пробеге `120990`):

```json
{
  "id": 1734567950000,
  "event": "service",
  "type": "ТО",
  "name": "Замена масла",
  "wallet": "4500",
  "probeg": 130010,
  "run": "9020",
  "date": "2027-06-19T10:00",
  "task_date": "2026-12-19",
  "task_probeg": 120990,
  "task_hours": 0,
  "done": false,
  "detailes": []
}
```

### Уведомления

- **Cordova/Android/iOS:** `loadPush()` отменяет все локальные уведомления и планирует:
  - задачи с `date > now` — на `task.date`;
  - детали с `dateEnd0 > now` и последней записью `history` = `install` — на `dateEnd0`.
- **Web/PWA:** отдельного push-канала в изученном коде нет; напоминания отображаются в интерфейсе (главная/«Все напоминания»), дата/пробег подсвечиваются.

---

## 2. Детали и ресурс (`detail`)

### Установка детали

1. `/add_detail/` (установленная деталь) или `/add_stock/` (склад).
2. Поля: категория `#cat` → `type` (для шин — `Tires` + `season`), `#name`, `#info`, `#a`, `#a0`, `#m`, `#p`, `#q`, `#u` (`pcs`/`l`), `#s`, `#adress`, `#information`, `#date`, `#probegStart`, ресурс: `#probegEnd0`/`#probegEnd`, `#hoursEnd0`/`#hoursEnd`, `#dateEnd0`, `#fuel_volume`, `#tank_volume`.
3. Кнопки:
   - **«Установить»** → `addEventDetail(true)`: сохраняет `detail` в `events`, затем `follows()` — диалог установки (пробег/кол-во/дата) → в `history` добавляется `{event:"install", date, probeg}`.
   - **«На склад»** (на `/add_detail/`) → `addEventDetail()`: сохраняет `detail` в `events` без `follows` (по факту деталь без истории установки).
   - На `/add_stock/`: «Установить» переносит на машину/предлагает выбрать машину; «На склад» → `stock.unshift(d)` + `saveData("stock", d, "")`.

```mermaid
sequenceDiagram
  autonumber
  participant U as Пользователь
  participant SPA as SPA (/add_detail/)
  participant DB as mycar.mobi/db/set.php
  U->>SPA: Заполнил деталь, нажал «Установить»
  SPA->>SPA: addEventDetail(true) → formDet(true)
  SPA->>DB: saveData('events', detail, car) (history: [])
  DB-->>SPA: 200
  SPA->>SPA: follows('', id) → диалог «Пробег установки / Кол-во / Дата»
  U->>SPA: OK
  SPA->>SPA: history.push({event:'install', date, probeg})
  SPA->>DB: saveData('events','',car,id)
  DB-->>SPA: 200
```

### Снятие / повторная установка (`follows`)

- Если последняя запись `history` — `install`, диалог предлагает:
  - «Снять» → `history.push({event:"remove", date, probeg, hours})`;
  - «В архив» → `archive = true` + запись `remove`.
- Если последняя запись — `remove` (или истории нет), диалог предлагает установить снова → `install`.
- Для шин (`type:"Tires"`) дополнительно вызывается `tires()` — подбор/учёт комплектов по сезону.

### Ресурс детали (`detailResources`)

- Ресурс задаётся в `probegEnd0`/`probegEnd`, `hoursEnd0`/`hoursEnd`, `dateEnd0` (дата окончания), `fuel_volume`/`tank_volume`.
- `detailResources(e).rate` рассчитывает остаток/износ (используется в карточке детали и экспорте).

### Архивация

- `archiveDet(id)` переключает `archive: true/false` у `detail` (или `stock`) и сохраняет `saveData`.

### Перенос детали на склад / со склада

- В `dialogDetail()` можно переключить деталь ↔ работа (`swiths`), удалить (`afterDet`), выбрать «со склада» (`d`) или «новая» (`f`).
- `transferToStock` / `prepareTransferData` / `splitDet` (в `det.js`) — перенос/разделение количества между складом и машиной.

## Связанные документы

- [04. Модель данных](04-data-model.md)
- [06. События: сервис и прочее](06-events-service-and-other.md)
- [08. Склад и заметки](08-stock-and-notes.md)
