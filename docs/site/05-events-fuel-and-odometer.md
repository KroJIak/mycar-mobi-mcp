# 05. События: топливо, масло, пробег, бак

## Общий принцип

Любое добавление/изменение/удаление события — это изменение массива `CarsData[car].events` и последующий `POST /db/set.php` всем блобом (см. [03. Данные и синхронизация](03-data-and-sync.md)). Отдельных REST-ручек «добавить заправку» нет.

```mermaid
flowchart TD
  A["Пользователь: Заправка / Пробег"] --> B{"Тип"}
  B -->|"Заправка"| C["addFuel() → sheet<br/>поля: дата, тип топлива, объём, цена, сумма, одометр, полный бак, адрес, комментарий"]
  B -->|"Пробег"| D["addProbeg() → dialog<br/>поля: пробег, комментарий, дата/время, моточасы"]
  C --> E["form(true): собрать объект события"]
  D --> E
  E --> F["saveData('events', event, car)"]
  F --> G["context[car].events.unshift(event), sort()"]
  G --> H["POST mycar.mobi/db/set.php<br/>{uid, CarsData, Stock, Notes, Settings, date}"]
  H --> I["200 → touch set.php {uid, date}"]
```

---

## 1. Заправка (`event: "fuel"`)

### Где в UI

- Кнопка «Заправка» на главном экране / пустом блоке «Добавить первую заправку» → `addFuel()` (sheet).
- Редактирование: `/add_fuel/#<id>` → `editEvent()`.
- Удаление: `delEvent(id, false, car, 'fuel')`.

### Контракт события

**Пример объекта в `CarsData[0].events`:**

```json
{
  "id": 1734567900001,
  "event": "fuel",
  "date": "2026-12-15T18:30",
  "type": "gasoline",
  "mark": "АИ-95",
  "volume": "35.5",
  "wallet": "2100",
  "price": "59.15",
  "probeg": "120450",
  "full": ["on"],
  "tank_volume": "",
  "tank_volume_before": "",
  "adblue_volume": "",
  "adblue_wallet": "",
  "balls": "",
  "balls_profit": "",
  "fuel_lost": [],
  "fuel_lost_oil": [],
  "cond": "",
  "speed": "",
  "exp": "",
  "adress": "АЗС Лукойл, Ленинградское ш., 12",
  "information": "Полный бак, АИ-95",
  "position": [],
  "photos": [],
  "photosLink": []
}
```

| Поле | Тип | Описание |
|---|---|---|
| `date` | string | `YYYY-MM-DDTHH:mm` (локальное) |
| `type` | enum | `gasoline`, `diesel`, `gas`, `electric` |
| `mark` | string | Марка топлива (`АИ-95`, `ДТ`, `Пропан`, `Slow` и т.п.) |
| `volume` | string | Объём, л (или кВт·ч) |
| `price` | string | Цена за единицу |
| `wallet` | string | Итоговая сумма |
| `probeg` | string | Одометр |
| `full` | `["on"]` \| `[]` | Полный бак |
| `tank_volume` | string | Уровень после заправки (если включён учёт бака) |
| `tank_volume_before` | string | Уровень до заправки |
| `adblue_volume`, `adblue_wallet` | string | AdBlue (дизель) |
| `balls`, `balls_profit` | string | Баллы/бонусы (списано/начислено) |
| `cond`, `speed`, `exp` | string | Состояние/стиль/расход (доп. поля) |
| `fuel_lost`, `fuel_lost_oil` | `[]` \| `["on"]` | Сброс/потеря топлива / замена масла (для `oil`) |
| `probeg_gasoline` | string | Одометр бензинового пробега (гибрид/ГБО) |
| `hours` | string | Моточасы (если включены) |
| `adress`, `information` | string | Место и комментарий |

### Запрос сохранения

```http
POST /db/set.php HTTP/1.1
Host: mycar.mobi
Content-Type: application/x-www-form-urlencoded

uid=u1d2e3f4g5h6i7j8k9l0m1n2o3p4&CarsData=%5B%7B%22car%22%3A%7B...%7D%2C%22events%22%3A%5B%7B%22id%22%3A1734567900001%2C%22event%22%3A%22fuel%22%2C...%7D%5D%7D%5D&Stock=%5B%5D&Notes=%5B%5D&Settings=%7B...%7D&date=1797677999000
```

**Ответ**: `200`.

### Расчёт и валидация

- При вводе `volume` + `price` → `wallet = price * volume`; при `wallet` + `price` → `volume`; при `wallet` + `volume` → `price`.
- Если `probeg` меньше последнего — предупреждение/проверка по дате.
- Если объём больше `car.volume_tank` на 5–15 л — диалог «объём больше бака?» с предложением обновить `car.volume_tank`.
- Полный бак (`full:["on"]`) участвует в расчёте расхода «от полного до полного».
- Расход: `(volume / (probeg - prevProbeg)) * 100` л/100 км (для миль/галлонов — MPG).

```mermaid
sequenceDiagram
  autonumber
  participant U as Пользователь
  participant SPA as SPA (addFuel)
  participant DB as mycar.mobi/db/set.php
  U->>SPA: Заполнил лист заправки
  SPA->>SPA: addEvent() → form(true)
  SPA->>SPA: saveData('events', d, car)
  SPA->>DB: POST set.php (полный блоб)
  DB-->>SPA: 200
  SPA->>DB: POST set.php {uid, date}
  DB-->>SPA: 200
  SPA->>SPA: router.refreshPage() / loadFuel()
  Note over SPA: Пересчёт fuel_expense, графика и «в баке ~»
```

---

## 2. Масло (`event: "oil"`)

Доступно, если у машины `car.oil = ["on"]` (в редакторе машины отмечен учёт масла). В листе заправки появляется тип «Масло».

**Пример:**

```json
{
  "id": 1734567901001,
  "event": "oil",
  "date": "2026-12-16T12:00",
  "type": "oil",
  "mark": "",
  "volume": "4.2",
  "wallet": "3800",
  "price": "904.76",
  "probeg": "120500",
  "full": ["on"],
  "fuel_lost": [],
  "fuel_lost_oil": [],
  "adress": "Автосервис \"Гараж\"",
  "information": "Масло 5W-30",
  "position": [],
  "photos": [],
  "photosLink": []
}
```

| Отличие от `fuel` | Значение |
|---|---|
| `event` | `"oil"` |
| `type` | `"oil"` |
| `mark` | `""` |
| Расход | л/1000 км (или л/100 моточасов) |
| `fuel_lost_oil` | `["on"]` — отметить как замену масла (сброс расчёта) |

---

## 3. Пробег (`event: "probeg"`)

### Где в UI

- Кнопка «+» / «Добавить пробег» на главной → `addProbeg()`.
- Также создаётся автоматически при сохранении машины в `edit_car`, если введён `probeg` больше последнего.

### Контракт

**Пример:**

```json
{
  "id": 1734567902001,
  "event": "probeg",
  "date": "2026-12-19T14:00",
  "probeg": "120900",
  "information": "Поездка на дачу"
}
```

| Поле | Описание |
|---|---|
| `probeg` | Новое значение одометра (строка или число) |
| `information` | Комментарий из поля «Комментарий» |
| `hours` | Моточасы (если включены) |
| `probeg_gasoline` | Одометр на бензине (для гибрида) |

**Диалог `addProbeg()` содержит поля:** `#probeg` (обязательно), `#probeg_gasoline` (гибрид), `#hours` (если `car.hour`), `#comment`, `#date` (datetime-local, max = сейчас). При вводе показывается дельта `(+900)` от последнего пробега.

```mermaid
sequenceDiagram
  autonumber
  participant U as Пользователь
  participant SPA as SPA (addProbeg)
  participant DB as mycar.mobi/db/set.php
  U->>SPA: Пробег 120900, дата 2026-12-19T14:00
  SPA->>SPA: add_probeg(p, d, h, '', comment)
  SPA->>SPA: saveData('events', {event:'probeg', id, date, probeg, information}, car)
  SPA->>DB: POST set.php (полный блоб)
  DB-->>SPA: 200
  SPA->>SPA: router.refreshPage(), loadProbegs()
```

---

## 4. Бак (`event: "tank"`)

Служебное событие для учёта переключений/уровня бака (ГБО/гибрид). Создаётся через `addTank(e)` → `addProbeg(e)`.

```json
{
  "id": 1734567903001,
  "event": "tank",
  "type": "gasoline",
  "date": "2026-12-19T15:00",
  "probeg": "120950",
  "hours": "",
  "information": "Переключение на бензин"
}
```

| Поле | Описание |
|---|---|
| `type` | `gasoline` \| `gas` \| `electric` |
| `probeg`, `hours`, `information` | Как у `probeg` |
| `probeg_gasoline` | Опционально |

---

## 5. Редактирование и удаление

- **Редактирование** (`editEvent`): открывается та же форма с `idE = <id>`, объект события заполняется из `context[car].events[indE]`, после сохранения — `saveData("events", "", car, id)`; для `oil` поле `fuel_lost` переносится в `fuel_lost_oil`.
- **Удаление** (`delEvent`): подтверждение → `splice` из массива → `saveData("events", "", car, id)`. Для `fuel`/`oil`/`probeg` дополнительных серверных действий нет (фото удаляются отдельно, если нигде не используются).

```mermaid
flowchart LR
  A["Событие в списке"] --> B{"Действие"}
  B -->|"Изменить"| C["/add_fuel/#id или /add_service/#id<br/>form() → Object.assign(event, form())"]
  B -->|"Удалить"| D["delEvent(id) → confirm → splice"]
  C --> E["saveData('events','',car,id)"]
  D --> E
  E --> F["POST set.php"]
```

## Связанные документы

- [04. Модель данных](04-data-model.md)
- [03. Данные и синхронизация](03-data-and-sync.md)
- [06. События: сервис и прочее](06-events-service-and-other.md)
- [07. Напоминания и детали](07-reminders-and-details.md)
