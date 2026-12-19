# 08. Склад и заметки

## 1. Склад (`Stock[]`)

### Назначение

Запчасти и расходники, купленные заранее. Не учитываются в расходах на машину до установки (тост: «Детали на складе не учитываются в тратах до установки на ТС»).

### Где в UI

- Боковое меню → «Склад» → `/all_stock/`.
- Добавление: `/add_stock/` (`pages/add_detail.html`, `type = "stock"`).
- Редактирование: `/add_stock/#<id>`.

### Создание позиции

```mermaid
sequenceDiagram
  autonumber
  participant U as Пользователь
  participant SPA as SPA (/add_stock/)
  participant DB as mycar.mobi/db/set.php
  U->>SPA: Заполнил категорию, название, цену, кол-во...
  U->>SPA: «На склад» → addEventDetail()
  SPA->>SPA: formDet(true) → d.event='stock', d.car=['stock']
  SPA->>SPA: stock.unshift(d), sort(stock)
  SPA->>DB: saveData('stock', d, '') → set.php {uid, Stock: [...]}
  DB-->>SPA: 200
  SPA->>SPA: toast «Детали на складе не учитываются...»
```

**Пример объекта `Stock[0]`:**

```json
{
  "id": 1734567990000,
  "event": "stock",
  "car": ["stock"],
  "type": "Тормозная система",
  "name": "Колодки тормозные",
  "season": "false",
  "info": "Передние",
  "a": "GDB1550",
  "a0": "",
  "m": "TRW",
  "p": "3200",
  "q": "1",
  "u": "pcs",
  "s": "3200",
  "adress": "Автозапчасти",
  "information": "",
  "date": "2026-12-19",
  "history": [],
  "position": [],
  "photos": [],
  "photosLink": []
}
```

| Поле | Описание |
|---|---|
| `car` | `["stock"]` — признак складской позиции |
| `event` | `"stock"` |
| `type` | Категория (`Тормозная система`, `Фильтр`, ...) |
| `name`, `info`, `a`, `a0`, `m` | Название, описание, номер, оригинальный номер, производитель |
| `p`, `q`, `u`, `s` | Цена, количество, единица, сумма |
| `date`, `adress`, `information` | Дата/место/комментарий |
| `history` | Установки/снятия |
| `archive` | `true` — в архиве |

### Установка со склада в сервис

- В форме сервиса (`/add_service/`) кнопка «СО СКЛАДА» → `detAddStock()` → выбор активной позиции склада (без истории или последняя запись `remove`).
- В `detailes` добавляется запись с `d = stock.id`; при сохранении сервиса `addDetail()` создаёт событие `detail` с `id = d` и историей `install`, а исходная позиция склада списывается/помечается (`removeDetStock`).
- Если на складе несколько машин/вариантов — `dialog_detail_transfer` предлагает выбрать, куда перенести.

```mermaid
flowchart TD
  A["Stock: Колодки (id=S)"] -->|"СО СКЛАДА в сервисе"| B["service.detailes.push({d:S, n, p, q...})"]
  B --> C["addDetail(service)"]
  C --> D["events.push({event:'detail', id:S, history:[install]})"]
  D --> E["removeDetStock / удаление из Stock"]
  E --> F["POST set.php: CarsData + Stock"]
```

### Архивация и удаление

- `archiveDet(id)` → `archive = true/false` → `saveData("stock", "", "", id)`.
- Удаление позиции склада: `delEvent(id, false, '', 'stock')` → подтверждение → `splice` → `saveData("stock", "", "", id)`.
- Если позиция установлена на машину, она хранится уже в `CarsData[].events` как `detail`.

---

## 2. Заметки (`Notes[]`)

### Где в UI

- Боковое меню → «Заметки» → `/note/`.
- Кнопка «+» (`.note-add`), редактирование карточки (`.note-edit`), сохранение (`.note-ok`), архив (`.note-archive`), удаление (`.note-del`), сортировка (`.sortNotes`).

### Создание/сохранение

1. `.note-add` → `notes.unshift({id:+new Date(), name:"", note:"", photos:[]})`.
2. Пользователь вводит заголовок `.note-title-input` и текст `.note-title-textarea`.
3. `.note-ok` → `noteOk(id)`:
   - если есть `name` или `note` или `photos.length` — формируется объект заметки;
   - новая → `saveData("notes", note)`;
   - изменённая → `notes[f] = note; saveData("notes", "", "", id)`.

**Пример `Notes[0]`:**

```json
{
  "id": "1734567253698",
  "edit": 1734567261010,
  "name": "Регламент ТО",
  "note": "Замена масла каждые 10 000 км или раз в год.",
  "photos": [],
  "tags": [],
  "archive": ""
}
```

| Поле | Тип | Описание |
|---|---|---|
| `id` | string | Timestamp строкой (совпадает с DOM `id` карточки) |
| `edit` | number | Время последнего сохранения |
| `name` | string | Заголовок |
| `note` | string | Текст заметки |
| `photos` | string[] | Вложения |
| `tags` | `{id, name, car?, tags?}[]` | Теги; тег может быть привязан к машине (`car`) |
| `archive` | `true` \| `""` | Архив |

### Удаление / архив

- `.note-del` → подтверждение → `notes.splice(f,1)` → `saveData("notes","","",+id)`.
- `.note-archive` → `notes[f].archive = !archive ? true : ""` → `saveData("notes","","",+id)`.
- Сортировка перетаскиванием меняет порядок `notes` и пишет `localStorage.Notes`, но не вызывает `saveData` до следующего сохранения.

### Запрос сохранения заметки

```http
POST /db/set.php HTTP/1.1
Host: mycar.mobi
Content-Type: application/x-www-form-urlencoded

uid=u1d2e3f4g5h6i7j8k9l0m1n2o3p4&CarsData=%5B...%5D&Stock=%5B%5D&Notes=%5B%7B%22id%22%3A%221734567253698%22%2C%22edit%22%3A1734567261010%2C%22name%22%3A%22%D0%A0%D0%B5%D0%B3%D0%BB%D0%B0%D0%BC%D0%B5%D0%BD%D1%82%20%D0%A2%D0%9E%22%2C%22note%22%3A%22...%22%2C%22photos%22%3A%5B%5D%2C%22tags%22%3A%5B%5D%2C%22archive%22%3A%22%22%7D%5D&Settings=%7B...%7D&date=1797677999000
```

**Ответ**: `200`.

```mermaid
sequenceDiagram
  autonumber
  participant U as Пользователь
  participant SPA as SPA (/note/)
  participant DB as mycar.mobi/db/set.php
  U->>SPA: + → ввод заголовка/текста → сохранить
  SPA->>SPA: noteOk(id) → объект note
  SPA->>SPA: notes.unshift(note) или notes[f]=note
  SPA->>DB: saveData('notes', ...) → set.php
  DB-->>SPA: 200
```

## Связанные документы

- [04. Модель данных](04-data-model.md)
- [07. Напоминания и детали](07-reminders-and-details.md)
- [03. Данные и синхронизация](03-data-and-sync.md)
