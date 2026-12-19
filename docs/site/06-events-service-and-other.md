# 06. События: сервис, прочие расходы/доходы, детали

## Общий поток

```mermaid
flowchart TD
  A["Главная → Сервис / Другое"] --> B["/add_service/ или /add_other/"]
  B --> C["add(page): заполнение формы, detailes=[], photos=[], position=[]"]
  C --> D["addEvent()"]
  D --> E["form(true): convertToData('#form') + id, event=type, photos, position, probeg, hours"]
  E --> F{"type"}
  F -->|"service"| G["d.detailes = detailes, walletLock?"]
  F -->|"other"| H["d.profit = 'true' | false"]
  G --> I["saveData('events', d, car)"]
  H --> I
  I --> J["POST db/set.php (полный блоб)"]
```

---

## 1. Сервис / ТО (`event: "service"`)

### Где в UI

- Кнопка «Сервис» → `/add_service/` (`pages/add.html`).
- «Добавить и создать напоминание» (`addEvent('task')`) — после сохранения открывает `/add_task/` с контекстом события.
- Редактирование: `/add_service/#<id>`.

### Контракт события

```json
{
  "id": 1734567904001,
  "event": "service",
  "type": "ТО",
  "name": "Замена масла",
  "wallet": "4500",
  "probeg": "120950",
  "hours": "",
  "date": "2026-12-19T15:00",
  "adress": "Автосервис \"Гараж\"",
  "information": "Масло 5W-30, фильтр",
  "position": [],
  "photos": [],
  "photosLink": [],
  "detailes": [
    { "n": "Замена масла", "p": 1500, "q": "1", "e": "work" },
    {
      "n": "Масляный фильтр",
      "a": "W 914/2",
      "m": "MANN",
      "p": 450,
      "q": 1,
      "u": "pcs",
      "s": 450,
      "type": "Фильтр",
      "season": "",
      "f": 1734567904100
    }
  ]
}
```

| Поле | Тип | Описание |
|---|---|---|
| `type` | string | Вид сервиса: `ТО`, `Ремонт`, `Замена`, `Тюнинг`, `Запчасть`, `Диагностика`, `Шиномонтаж`, `Другое` |
| `name` | string | Название работы (необязательно для сервиса) |
| `wallet` | string | Сумма |
| `probeg`, `hours` | string/number | Одометр/моточасы |
| `detailes` | array | Работы (`e:"work"`) и детали (см. [04. Модель данных](04-data-model.md)) |
| `walletLock` | `1` (опционально) | Сумма зафиксирована вручную и не пересчитывается из деталей |
| `adress`, `information` | string | Место, комментарий |
| `photos`, `photosLink`, `position` | | Вложения |

### Детали внутри сервиса

Добавление детали в сервис (`dialogDetail()`):

- **Новая деталь** (`f`): создаётся будущее событие `detail` с `id = f` и `history:[{event:"install", date, probeg}]`; в `service.detailes` остаётся запись с `f`.
- **Со склада** (`d`): списывается позиция `Stock` с `id = d`, создаётся `detail` с историей установки; в `service.detailes` — запись с `d`/`id`.
- **Работа** (`e:"work"`): просто строка с названием и суммой, без создания `detail`.
- Если сумма `wallet` не зафиксирована (`walletLock`), она пересчитывается как сумма `p*q`/`s` по `detailes` (см. `detailesList`/`walletRefresh`).

```mermaid
sequenceDiagram
  autonumber
  participant U as Пользователь
  participant SPA as SPA (add.html + det.js)
  participant DB as mycar.mobi/db/set.php
  U->>SPA: Заполнил сервис + детали
  SPA->>SPA: addEvent() → form(true)
  SPA->>SPA: saveData('events', service, car)
  SPA->>SPA: addDetail(service)
  loop по каждой detailes[i] с f/d
    SPA->>SPA: создать событие detail (history install)
    SPA->>DB: saveData('events', detail, car)
  end
  SPA->>DB: POST set.php (полный блоб)
  DB-->>SPA: 200
```

---

## 2. Прочие расходы и доходы (`event: "other"`)

### Где в UI

- Кнопка «Другое» → `/add_other/`.
- Переключатель «Расход» / «Доход» (`.button_expense` / `.button_profit`).
- Редактирование: `/add_other/#<id>`.

### Контракт

**Расход:**

```json
{
  "id": 1734567905001,
  "event": "other",
  "name": "Мойка",
  "wallet": "600",
  "probeg": "120970",
  "date": "2026-12-19T16:00",
  "adress": "Автомойка",
  "information": "Комплексная мойка",
  "profit": false,
  "position": [],
  "photos": [],
  "photosLink": []
}
```

**Доход:**

```json
{
  "id": 1734567905002,
  "event": "other",
  "name": "Компенсация",
  "wallet": "1000",
  "probeg": "120980",
  "date": "2026-12-19T16:30",
  "information": "Возврат за парковку",
  "profit": "true",
  "position": [],
  "photos": [],
  "photosLink": []
}
```

| Поле | Тип | Описание |
|---|---|---|
| `name` | string | Название (обязательно) |
| `wallet` | string | Сумма |
| `profit` | `false` \| `"true"` | `false` — расход, строка `"true"` — доход |
| `probeg`, `date`, `adress`, `information` | | Как у остальных событий |

> [!NOTE] Квирк
> У дохода `profit` — строка `"true"`, у расхода — булево `false` (не `"false"`).

```mermaid
flowchart LR
  A["/add_other/"] --> B{"Нажат .button_profit?"}
  B -->|"нет"| C["profit = false"]
  B -->|"да"| D["profit = 'true'"]
  C --> E["form(true) → saveData('events', d, car)"]
  D --> E
  E --> F["POST db/set.php"]
```

---

## 3. Деталь (`event: "detail"`) — как событие

Подробная логика деталей и склада — в [07. Напоминания и детали](07-reminders-and-details.md) и [08. Склад и заметки](08-stock-and-notes.md). Здесь — контракт события.

**Пример установленной детали:**

```json
{
  "id": 1734567906001,
  "event": "detail",
  "type": "Фильтр",
  "name": "Масляный фильтр",
  "season": "false",
  "info": "MANN W 914/2",
  "a": "W 914/2",
  "a0": "",
  "m": "MANN",
  "p": "450",
  "q": "1",
  "u": "pcs",
  "s": "450",
  "adress": "Автозапчасти",
  "information": "Куплен в запас",
  "date": "2026-12-19",
  "probegStart": "120980",
  "history": [
    { "event": "install", "date": "2026-12-19", "probeg": "120980" }
  ],
  "position": [],
  "photos": [],
  "photosLink": []
}
```

| Поле | Описание |
|---|---|
| `type` | Категория (`Шины`, `Двигатель`, ..., `Фильтр`, `Топливо`); для шин `type:"Tires"` + `season` |
| `name`, `info`, `a`, `a0`, `m` | Название, описание, номер, оригинальный номер, производитель |
| `p`, `q`, `u`, `s` | Цена, количество, единица (`pcs`/`l`), сумма |
| `date` | Дата приобретения/установки (`YYYY-MM-DD`) |
| `probegStart` | Пробег детали на момент старта (для б/у) |
| `history` | Список `{event:"install"|"remove", date, probeg, hours?}` |
| `archive` | `true`, если деталь в архиве |

**Установка/снятие** (`follows()`): добавляет в `history` запись `install` или `remove`; при частичном снятии/замене количества может создаваться новая деталь с новым `id`.

---

## 4. Перевод сервис ↔ прочее (`transfer`)

- В меню редактирования события сервиса/прочего есть «Перевести в …».
- Меняет `event` на `"other"` или `"service"`.
- Если переводится `detail` → `service`: подставляет `detailes:[{n,a,m,p,q,s}]`, `type = "Запчасть"`, `wallet = s || p`, `id = now`, `date = history[0].date + "T00:00"`.

```mermaid
stateDiagram-v2
  [*] --> service: addEvent('service')
  [*] --> other: addEvent('other')
  service --> other: transfer()
  other --> service: transfer()
  service --> service: addEvent('task') → /add_task/ (context)
```

## Связанные документы

- [04. Модель данных](04-data-model.md)
- [05. События: топливо и пробег](05-events-fuel-and-odometer.md)
- [07. Напоминания и детали](07-reminders-and-details.md)
- [11. Флоу и сценарии](11-flows.md)
